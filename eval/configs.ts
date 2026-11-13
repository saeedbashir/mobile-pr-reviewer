import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callClaude, type AuthMode, type CallResult, type ModelUsage, type Runner } from "../src/claude.js";
import { keepFinding } from "../src/diff.js";
import { ground, retryMessage } from "../src/grounding.js";
import { renderFiles, systemPromptB0, systemPromptWithRules } from "../src/prompt.js";
import { rulesFor } from "../src/rules.js";
import { ModelOutput, modelOutputJsonSchema, type ModelFinding, type RuleId } from "../src/schema.js";
import type { Case } from "./cases.js";

/** Plan section 7, configurations compared. costRank orders the README's recommendation. */
export const CONFIGS = {
  B0: { costRank: 0, verifier: false, implemented: true, about: "One call, general instruction, rule ids and names only" },
  B1: { costRank: 1, verifier: false, implemented: true, about: "One call, full rule criteria" },
  C1: { costRank: 2, verifier: false, implemented: true, about: "B1 plus few-shot examples" },
  B1V: { costRank: 3, verifier: true, implemented: false, about: "B1 plus independent verification (milestone 4)" },
  C2: { costRank: 4, verifier: false, implemented: false, about: "C1 split per file plus the integration pass (milestone 4)" },
  C3: { costRank: 5, verifier: true, implemented: false, about: "C2 plus independent verification (milestone 4)" },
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
  /** After grounding and the change filter: what the product would post. */
  findings: ModelFinding[];
  /** Grounded, but its construct was not touched by the change. */
  preExisting: ModelFinding[];
  droppedGrounding: { finding: ModelFinding; error: string }[];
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
    (keepFinding(cf.parsed, cf.change, f.line_start) ? out.findings : out.preExisting).push(f);
  }
  return out;
}

/**
 * Runs one single-call configuration (B0, B1, C1) on one case: the call, the
 * grounding checks with one retry, then the change filter. Returns the outcome
 * and the raw CLI outputs for the harness to store.
 */
export async function runSingleCall(
  config: "B0" | "B1" | "C1",
  c: Case,
  repeat: number,
  attempt: number,
  s: RunSettings,
): Promise<{ outcome: Outcome; raw: string[] }> {
  const files = new Map(c.files.map((f) => [f.path, f.head]));
  const applicable = s.rules.filter((r) => c.files.some((f) => rulesFor(f.path).includes(r)));
  const { text, tag } = renderFiles(c.files);
  const dir = await mkdtemp(join(tmpdir(), "mpr-eval-"));
  const calls: CallRecord[] = [];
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
  const finish = () => {
    outcome.calls = calls.map(({ rawStdout: _raw, ...rest }) => rest);
    outcome.costUsd = calls.reduce((a, r) => a + r.costUsd, 0);
    outcome.durationMs = calls.reduce((a, r) => a + r.durationMs, 0);
    return { outcome, raw: calls.map((r) => r.rawStdout) };
  };
  try {
    if (applicable.length === 0) {
      // No in-scope rule applies to any file: nothing to ask, nothing to pay for.
      outcome.ok = true;
      return finish();
    }
    const systemPromptFile = join(dir, "system.md");
    const system =
      config === "B0"
        ? systemPromptB0(applicable, tag)
        : await systemPromptWithRules(s.rulesDir, applicable, tag, config === "C1");
    await writeFile(systemPromptFile, system);
    const call = async (prompt: string) => {
      const r = await callClaude(
        {
          mode: s.mode,
          systemPromptFile,
          jsonSchema: modelOutputJsonSchema(),
          prompt,
          model: s.model,
          effort: s.effort,
          maxBudgetUsd: s.maxBudgetUsdPerCall,
          timeoutMs: s.timeoutMs,
        },
        s.runner,
      );
      calls.push(toRecord(r));
      if (!r.ok) return { error: `${r.failure}: ${r.reason}`, failure: r.failure };
      const parsed = ModelOutput.safeParse(r.output);
      if (!parsed.success) return { error: "output did not match the schema", failure: "schema-mismatch" };
      return { findings: parsed.data.findings };
    };

    const first = await call(text);
    if (!first.findings) {
      outcome.failure = first.failure;
      outcome.reason = first.error;
      return finish();
    }
    let g = ground(first.findings, files);
    const passed = [...g.passed];
    const other = [...g.other];
    if (g.failed.length) {
      const retry = await call(`${text}\n\n${retryMessage(g.failed)}`);
      if (retry.findings) {
        const g2 = ground(retry.findings, files);
        // The retry may repeat findings that already passed; keep one of each.
        const seen = new Set(passed.map(findingKey));
        passed.push(...g2.passed.filter((f) => !seen.has(findingKey(f))));
        other.push(...g2.other);
        g = g2;
      }
      outcome.droppedGrounding = g.failed;
    }
    outcome.other = other;
    Object.assign(outcome, applyChangeFilter(c, passed, s.rules));
    outcome.ok = true;
    return finish();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function runConfig(config: ConfigId, c: Case, repeat: number, attempt: number, s: RunSettings) {
  if (config === "B0" || config === "B1" || config === "C1") return runSingleCall(config, c, repeat, attempt, s);
  throw new Error(`Configuration ${config} is not built yet: ${CONFIGS[config].about}.`);
}
