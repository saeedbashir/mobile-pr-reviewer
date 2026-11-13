import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callClaude, type AuthMode, type CallResult, type ModelUsage, type Runner } from "../src/claude.js";
import { keepFinding } from "../src/diff.js";
import { ground, retryMessage } from "../src/grounding.js";
import { renderFiles, systemPromptB0, systemPromptVerifier, systemPromptWithRules, type ReviewFile } from "../src/prompt.js";
import { RULES, rulesFor } from "../src/rules.js";
import {
  ModelOutput,
  modelOutputJsonSchema,
  VerifierOutput,
  verifierJsonSchema,
  type ModelFinding,
  type RuleId,
} from "../src/schema.js";
import type { Case } from "./cases.js";

/** Plan section 7, configurations compared. costRank orders the README's recommendation. */
export const CONFIGS = {
  B0: { costRank: 0, verifier: false, implemented: true, about: "One call, general instruction, rule ids and names only" },
  B1: { costRank: 1, verifier: false, implemented: true, about: "One call, full rule criteria" },
  C1: { costRank: 2, verifier: false, implemented: true, about: "B1 plus few-shot examples" },
  B1V: { costRank: 3, verifier: true, implemented: true, about: "B1 plus independent verification" },
  C2: { costRank: 4, verifier: false, implemented: true, about: "C1 split into one call per file (the integration pass is not built yet)" },
  C3: { costRank: 5, verifier: true, implemented: true, about: "C2 plus independent verification" },
} as const;
export type ConfigId = keyof typeof CONFIGS;
export const isConfigId = (s: string): s is ConfigId => s in CONFIGS;

export interface RunSettings {
  mode: AuthMode;
  model: string;
  effort: string;
  maxBudgetUsdPerCall: number;
  timeoutMs: number;
  rulesDir: string;
  /** Rules in scope for this run. Findings for other rules are set aside, not scored. */
  rules: RuleId[];
  runner?: Runner;
  /** Parallel calls inside one case (per-file pass, verification). */
  innerConcurrency?: number;
}

export interface CallRecord {
  ok: boolean;
  failure?: string;
  reason?: string;
  costUsd: number;
  durationMs: number;
  numTurns: number | null;
  usage: Record<string, ModelUsage>;
  apiKeySource: string | null;
  rawStdout: string;
}

/** What one configuration produced for one case and repeat. Pure data, so scoring never needs a model call. */
export interface Outcome {
  config: ConfigId;
  caseId: string;
  repeat: number;
  attempt: number;
  ok: boolean;
  failure?: string;
  reason?: string;
  /** After grounding, the change filter and (for B1V and C3) verification: what the product would post. */
  findings: ModelFinding[];
  /** Grounded, but its construct was not touched by the change. Never verified. */
  preExisting: ModelFinding[];
  droppedGrounding: { finding: ModelFinding; error: string }[];
  /** Passed the change filter but the verifier did not confirm it. */
  rejectedByVerifier?: { finding: ModelFinding; reason: string }[];
  other: ModelFinding[];
  outOfScope: ModelFinding[];
  calls: Omit<CallRecord, "rawStdout">[];
  costUsd: number;
  durationMs: number;
}

const toRecord = (r: CallResult): CallRecord => ({
  ok: r.ok,
  failure: r.ok ? undefined : r.failure,
  reason: r.ok ? undefined : r.reason,
  costUsd: r.costUsd,
  durationMs: r.durationMs,
  numTurns: r.numTurns,
  usage: r.usage,
  apiKeySource: r.apiKeySource,
  rawStdout: r.rawStdout,
});

const findingKey = (f: ModelFinding) => `${f.rule_id}|${f.file}|${f.line_start}|${f.line_end}`;
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Splits grounded findings into what the product would post and what it
 * would count as pre-existing. Used at run time and again by the scorer, so a
 * rescore always applies the current filter.
 */
export function applyChangeFilter(c: Case, findings: ModelFinding[], rules: RuleId[]) {
  const out = { findings: [] as ModelFinding[], preExisting: [] as ModelFinding[], outOfScope: [] as ModelFinding[] };
  for (const f of findings) {
    if (f.rule_id === "other") continue;
    if (!rules.includes(f.rule_id)) {
      out.outOfScope.push(f);
      continue;
    }
    const cf = c.files.find((x) => x.path === f.file);
    if (!cf) continue;
    (keepFinding(cf.parsed, cf.change, f.line_start) ? out.findings : out.preExisting).push(f);
  }
  return out;
}

/** Runs async jobs, at most `limit` at a time, keeping result order. */
async function mapLimit<T, R>(items: T[], limit: number, job: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await job(items[i]!);
      }
    }),
  );
  return out;
}

/** Shared call plumbing for one case: a temp folder for prompt files and a log of every call. */
class CallLog {
  readonly calls: CallRecord[] = [];
  private constructor(readonly dir: string, private readonly s: RunSettings) {}
  static async open(s: RunSettings) {
    return new CallLog(await mkdtemp(join(tmpdir(), "mpr-eval-")), s);
  }
  async close() {
    await rm(this.dir, { recursive: true, force: true });
  }
  async call(systemPrompt: string, jsonSchema: string, prompt: string): Promise<{ output?: unknown; failure?: string; error?: string }> {
    const systemPromptFile = join(this.dir, `system-${this.calls.length}-${Math.random().toString(36).slice(2)}.md`);
    await writeFile(systemPromptFile, systemPrompt);
    const r = await callClaude(
      {
        mode: this.s.mode,
        systemPromptFile,
        jsonSchema,
        prompt,
        model: this.s.model,
        effort: this.s.effort,
        maxBudgetUsd: this.s.maxBudgetUsdPerCall,
        timeoutMs: this.s.timeoutMs,
      },
      this.s.runner,
    );
    this.calls.push(toRecord(r));
    return r.ok ? { output: r.output } : { failure: r.failure, error: `${r.failure}: ${r.reason}` };
  }
}

interface ReviewResult {
  passed: ModelFinding[];
  other: ModelFinding[];
  dropped: { finding: ModelFinding; error: string }[];
  failure?: string;
  error?: string;
}

/**
 * One review call over some files with some rules, then grounding with its
 * single retry. B0 gets rule ids and names; B1 the criteria; C1 and C2 the
 * criteria plus examples.
 */
async function reviewOnce(log: CallLog, files: ReviewFile[], rules: RuleId[], style: "B0" | "B1" | "C1", s: RunSettings): Promise<ReviewResult> {
  const contents = new Map(files.map((f) => [f.path, f.head]));
  const { text, tag } = renderFiles(files);
  const system = style === "B0" ? systemPromptB0(rules, tag) : await systemPromptWithRules(s.rulesDir, rules, tag, style === "C1");
  const ask = async (prompt: string) => {
    const r = await log.call(system, modelOutputJsonSchema(), prompt);
    if (r.failure) return { failure: r.failure, error: r.error };
    const parsed = ModelOutput.safeParse(r.output);
    return parsed.success ? { findings: parsed.data.findings } : { failure: "schema-mismatch", error: "output did not match the schema" };
  };
  const first = await ask(text);
  if (!first.findings) return { passed: [], other: [], dropped: [], failure: first.failure, error: first.error };
  let g = ground(first.findings, contents);
  const passed = [...g.passed];
  const other = [...g.other];
  if (g.failed.length) {
    const retry = await ask(`${text}\n\n${retryMessage(g.failed)}`);
    if (retry.findings) {
      const g2 = ground(retry.findings, contents);
      // The retry may repeat findings that already passed; keep one of each.
      const seen = new Set(passed.map(findingKey));
      passed.push(...g2.passed.filter((f) => !seen.has(findingKey(f))));
      other.push(...g2.other);
      g = g2;
    }
  }
  return { passed, other, dropped: g.failed };
}

/**
 * Stage 7: an independent check of each finding. A finding is kept only if
 * the verifier confirms it and quotes code that is really in the file. A
 * verifier call that fails keeps nothing: an unverified finding is not posted.
 */
async function verify(log: CallLog, c: Case, findings: ModelFinding[], s: RunSettings) {
  const kept: ModelFinding[] = [];
  const rejected: { finding: ModelFinding; reason: string }[] = [];
  const results = await mapLimit(findings, s.innerConcurrency ?? 4, async (f) => {
    const file = c.files.find((x) => x.path === f.file)!;
    const { text, tag } = renderFiles([file]);
    const system = await systemPromptVerifier(s.rulesDir, f.rule_id as RuleId, tag);
    const prompt = `${text}\n\nFinding to check:\n- rule: ${f.rule_id}\n- file: ${f.file}\n- lines: ${f.line_start}-${f.line_end}\n- quoted code:\n\`\`\`\n${f.evidence}\n\`\`\``;
    const r = await log.call(system, verifierJsonSchema(), prompt);
    if (r.failure) return { f, ok: false, reason: `verifier call failed: ${r.error}` };
    const v = VerifierOutput.safeParse(r.output);
    if (!v.success) return { f, ok: false, reason: "verifier output did not match the schema" };
    if (!v.data.confirmed) return { f, ok: false, reason: v.data.reason };
    const ev = squash(v.data.evidence);
    if (ev.length < 8 || !squash(file.head).includes(ev)) return { f, ok: false, reason: "verifier confirmed but its evidence is not in the file" };
    return { f, ok: true, reason: v.data.reason };
  });
  for (const r of results) {
    if (r.ok) kept.push(r.f);
    else rejected.push({ finding: r.f, reason: r.reason });
  }
  return { kept, rejected };
}

/** Runs one configuration on one case and returns the outcome and every raw CLI output. */
export async function runConfig(config: ConfigId, c: Case, repeat: number, attempt: number, s: RunSettings): Promise<{ outcome: Outcome; raw: string[] }> {
  const outcome: Outcome = {
    config,
    caseId: c.id,
    repeat,
    attempt,
    ok: false,
    findings: [],
    preExisting: [],
    droppedGrounding: [],
    other: [],
    outOfScope: [],
    calls: [],
    costUsd: 0,
    durationMs: 0,
  };
  const log = await CallLog.open(s);
  const finish = () => {
    outcome.calls = log.calls.map(({ rawStdout: _raw, ...rest }) => rest);
    outcome.costUsd = log.calls.reduce((a, r) => a + r.costUsd, 0);
    outcome.durationMs = log.calls.reduce((a, r) => a + r.durationMs, 0);
    return { outcome, raw: log.calls.map((r) => r.rawStdout) };
  };
  try {
    const applicable = s.rules.filter((r) => c.files.some((f) => rulesFor(f.path).includes(r)));
    if (applicable.length === 0) {
      // No in-scope rule applies to any file: nothing to ask, nothing to pay for.
      outcome.ok = true;
      return finish();
    }
    let review: ReviewResult;
    if (config === "B0" || config === "B1" || config === "C1" || config === "B1V") {
      review = await reviewOnce(log, c.files, applicable, config === "B1V" ? "B1" : config, s);
    } else {
      // C2 and C3: one call per changed file, with only that file's per-file rules.
      if (applicable.some((r) => RULES[r].pass === "integration")) {
        throw new Error(`${config} needs the integration pass, which is not built yet; leave ${applicable.filter((r) => RULES[r].pass === "integration").join(", ")} out of this run.`);
      }
      const perFile = await mapLimit(
        c.files.filter((f) => applicable.some((r) => rulesFor(f.path).includes(r))),
        s.innerConcurrency ?? 4,
        (f) => reviewOnce(log, [f], applicable.filter((r) => rulesFor(f.path).includes(r)), "C1", s),
      );
      const failed = perFile.find((r) => r.failure);
      review = failed
        ? { passed: [], other: [], dropped: [], failure: failed.failure, error: failed.error }
        : {
            passed: perFile.flatMap((r) => r.passed),
            other: perFile.flatMap((r) => r.other),
            dropped: perFile.flatMap((r) => r.dropped),
          };
    }
    if (review.failure) {
      outcome.failure = review.failure;
      outcome.reason = review.error;
      return finish();
    }
    outcome.other = review.other;
    outcome.droppedGrounding = review.dropped;
    Object.assign(outcome, applyChangeFilter(c, review.passed, s.rules));
    if (CONFIGS[config].verifier && outcome.findings.length) {
      const v = await verify(log, c, outcome.findings, s);
      outcome.findings = v.kept;
      outcome.rejectedByVerifier = v.rejected;
    }
    outcome.ok = true;
    return finish();
  } finally {
    await log.close();
  }
}

/** Kept for callers that run a single-call configuration. */
export const runSingleCall = (config: "B0" | "B1" | "C1", c: Case, repeat: number, attempt: number, s: RunSettings) =>
  runConfig(config, c, repeat, attempt, s);
