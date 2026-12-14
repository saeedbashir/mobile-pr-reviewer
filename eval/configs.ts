import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callClaude, type AuthMode, type CallResult, type ModelUsage, type Runner } from "../src/claude.js";
import { allTokens } from "../src/cost.js";
import { keepFindingRange } from "../src/diff.js";
import { gatherContext, renderExcerpts, type CodeSource, type Excerpt } from "../src/context.js";
import { ground, quotedLinesInFile, retryMessage, ruleCheckError } from "../src/grounding.js";
import { renderFiles, systemPromptB0, systemPromptContextCheck, systemPromptVerifier, systemPromptWithRules, type ReviewFile } from "../src/prompt.js";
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
  B1X: { costRank: 6, verifier: true, implemented: true, about: "B1 plus a context check: verification with excerpts from other files (ADR 12)" },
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
  /**
   * A token budget shared by every call in the case (input plus output). Once
   * spent, no further call starts and the outcome is marked partial. This is
   * the spend limit for one review; --max-budget-usd does not limit spend.
   */
  tokenBudget?: { limit: number; used: number };
  /**
   * Called on findings after the change filter and before verification, so
   * the Action can drop already-posted or suppressed findings before paying
   * to verify them (plan section 4: filter, deduplicate, then verify).
   */
  beforeVerify?: (findings: ModelFinding[]) => ModelFinding[];
  /**
   * The Action posts what a partial review did verify. The evaluation must not:
   * a partial outcome scored as complete would count the failed file's bugs as
   * misses. Without this, a partial outcome is returned as a failed attempt.
   */
  keepPartial?: boolean;
  /** The reviewed commit, for B1X's context check. Required by B1X, unused otherwise. */
  context?: CodeSource;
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
  /** B1X: the excerpts each checked finding was shown, and the check's reason, kept or not. */
  contextChecks?: { finding: ModelFinding; confirmed: boolean; reason: string; excerpts: Omit<Excerpt, "text">[] }[];
  /**
   * Set when some, but not all, of the work failed: per-file calls or
   * verifier calls that failed, or the token budget ran out. What did succeed
   * is kept; unverified findings are never posted.
   */
  partial?: { failedFiles: string[]; verifierFailures: number; budgetExhausted: boolean };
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
    (keepFindingRange(cf.parsed, cf.change, f.line_start, f.line_end) ? out.findings : out.preExisting).push(f);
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
export class CallLog {
  readonly calls: CallRecord[] = [];
  /** Set when any call ran under the wrong credential: the whole run is then a failure. */
  authMismatch = false;
  private constructor(readonly dir: string, private readonly s: RunSettings) {}
  static async open(s: RunSettings) {
    return new CallLog(await mkdtemp(join(tmpdir(), "mpr-eval-")), s);
  }
  async close() {
    await rm(this.dir, { recursive: true, force: true });
  }
  async call(systemPrompt: string, jsonSchema: string, prompt: string): Promise<{ output?: unknown; failure?: string; error?: string }> {
    const budget = this.s.tokenBudget;
    if (budget && budget.used >= budget.limit) return { failure: "token-budget", error: "token-budget: the review's token budget is spent" };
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
    if (budget) budget.used += allTokens(r.usage);
    if (!r.ok && r.failure === "auth-mismatch") this.authMismatch = true;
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
  // Rule checks run last and are never retried (src/grounding.ts, ruleCheckError).
  const dropped = [...g.failed];
  const kept: ModelFinding[] = [];
  for (const f of passed) {
    const error = ruleCheckError(f, contents);
    if (error) dropped.push({ finding: f, error });
    else kept.push(f);
  }
  return { passed: kept, other, dropped };
}

/**
 * Stage 7: an independent check of each finding. A finding is kept only if
 * the verifier confirms it and quotes code that is really in the file. A
 * verifier call that fails keeps nothing: an unverified finding is not posted.
 */
async function verify(log: CallLog, c: Case, findings: ModelFinding[], s: RunSettings, withContext: boolean) {
  const kept: ModelFinding[] = [];
  const rejected: { finding: ModelFinding; reason: string }[] = [];
  const checks: NonNullable<Outcome["contextChecks"]> = [];
  const results = await mapLimit(findings, s.innerConcurrency ?? 4, async (f) => {
    const file = c.files.find((x) => x.path === f.file)!;
    const r = await checkFinding(log, file, f, s, withContext);
    if (r.excerpts) checks.push({ finding: f, confirmed: r.ok, reason: r.reason, excerpts: r.excerpts.map(({ text: _t, ...e }) => e) });
    return { f, ...r };
  });
  let failures = 0;
  for (const r of results) {
    if (r.ok) kept.push(r.f);
    else if (r.failed) failures++;
    else rejected.push({ finding: r.f, reason: r.reason });
  }
  // A failed verifier call is an outage, not a rejection: it is counted, and the finding is not posted.
  return { kept, rejected, failures, checks };
}

/**
 * One verification call for one finding: the plain verifier, or with
 * excerpts from other files when withContext is set (the context check).
 * Exported so the trial on labelled findings runs exactly this.
 */
export async function checkFinding(
  log: CallLog,
  file: ReviewFile,
  f: ModelFinding,
  s: RunSettings,
  withContext: boolean,
): Promise<{ ok: boolean; failed?: boolean; reason: string; excerpts?: Excerpt[] }> {
  const { text, tag } = renderFiles([file]);
  const finding = `Finding to check:\n- rule: ${f.rule_id}\n- file: ${f.file}\n- lines: ${f.line_start}-${f.line_end}\n- quoted code:\n\`\`\`\n${f.evidence}\n\`\`\``;
  let system: string;
  let prompt: string;
  let excerpts: Excerpt[] | undefined;
  if (withContext) {
    if (!s.context) throw new Error("the context check needs the reviewed commit (RunSettings.context)");
    excerpts = await gatherContext(f, file.head, s.context);
    const ctx = renderExcerpts(excerpts);
    system = await systemPromptContextCheck(s.rulesDir, f.rule_id as RuleId, tag, ctx.tag);
    prompt = `${text}\n\n${ctx.text || "(No excerpts were found.)"}\n\n${finding}`;
  } else {
    system = await systemPromptVerifier(s.rulesDir, f.rule_id as RuleId, tag);
    prompt = `${text}\n\n${finding}`;
  }
  const r = await log.call(system, verifierJsonSchema(), prompt);
  if (r.failure) return { ok: false, failed: true, reason: `verifier call failed: ${r.error}`, excerpts };
  const v = VerifierOutput.safeParse(r.output);
  if (!v.success) return { ok: false, reason: "verifier output did not match the schema", excerpts };
  if (!v.data.confirmed) return { ok: false, reason: v.data.reason, excerpts };
  if (!quotedLinesInFile(v.data.evidence, file.head, f)) {
    return { ok: false, reason: "verifier confirmed but its evidence is not in the file at this finding", excerpts };
  }
  return { ok: true, reason: v.data.reason, excerpts };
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
    if (config === "B0" || config === "B1" || config === "C1" || config === "B1V" || config === "B1X") {
      review = await reviewOnce(log, c.files, applicable, config === "B1V" || config === "B1X" ? "B1" : config, s);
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
      // One file's failure does not throw away the other files' results.
      const reviewed = c.files.filter((f) => applicable.some((r) => rulesFor(f.path).includes(r)));
      const failedFiles = reviewed.filter((_, i) => perFile[i]!.failure).map((f) => f.path);
      const firstFailure = perFile.find((r) => r.failure);
      review =
        firstFailure && failedFiles.length === perFile.length
          ? { passed: [], other: [], dropped: [], failure: firstFailure.failure, error: firstFailure.error }
          : {
              passed: perFile.flatMap((r) => r.passed),
              other: perFile.flatMap((r) => r.other),
              dropped: perFile.flatMap((r) => r.dropped),
            };
      if (failedFiles.length && !review.failure) {
        outcome.partial = { failedFiles, verifierFailures: 0, budgetExhausted: perFile.some((r) => r.failure === "token-budget") };
      }
    }
    if (log.authMismatch) {
      // Checked first: another failure (a timeout in another file, say) must not mask it.
      outcome.failure = "auth-mismatch";
      outcome.reason = "a call ran under a credential that does not match the mode";
      return finish();
    }
    if (review.failure) {
      outcome.failure = review.failure;
      outcome.reason = review.error;
      return finish();
    }
    outcome.other = review.other;
    outcome.droppedGrounding = review.dropped;
    Object.assign(outcome, applyChangeFilter(c, review.passed, s.rules));
    if (s.beforeVerify) outcome.findings = s.beforeVerify(outcome.findings);
    if (CONFIGS[config].verifier && outcome.findings.length) {
      const v = await verify(log, c, outcome.findings, s, config === "B1X");
      outcome.findings = v.kept;
      outcome.rejectedByVerifier = v.rejected;
      if (config === "B1X") outcome.contextChecks = v.checks;
      if (v.failures) {
        outcome.partial = {
          failedFiles: outcome.partial?.failedFiles ?? [],
          verifierFailures: v.failures,
          budgetExhausted: (outcome.partial?.budgetExhausted ?? false) || (s.tokenBudget ? s.tokenBudget.used >= s.tokenBudget.limit : false),
        };
      }
    }
    if (log.authMismatch) {
      // Every call shares one environment, so a wrong credential anywhere taints the run.
      outcome.ok = false;
      outcome.failure = "auth-mismatch";
      outcome.reason = "a call ran under a credential that does not match the mode";
      return finish();
    }
    if (outcome.partial && !s.keepPartial) {
      outcome.ok = false;
      outcome.failure = "partial";
      outcome.reason = `partial: ${outcome.partial.failedFiles.length} file(s) failed, ${outcome.partial.verifierFailures} verifier call(s) failed`;
      return finish();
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
