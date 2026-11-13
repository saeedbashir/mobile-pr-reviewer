/**
 * Evaluation harness (plan section 7). One run = one configuration over one
 * case set, with repeats. Everything is written to results/runs/<run-id>/:
 *
 *   meta.json        model, effort, CLI version, auth mode, git commit, case-set hash, scorer hash
 *   outcomes.jsonl   one line per finished (case, repeat, attempt)
 *   raw/             every raw CLI output, so scoring changes never need a model call
 *
 * A run resumes where it stopped: finished work is skipped, failed attempts are
 * retried up to --max-attempts.
 *
 * Usage:
 *   MPR_AUTH_MODE=subscription npm run eval:run -- --config B0 --set dev --rules SW-RETAIN-CYCLE,IAP-TXN-LIFECYCLE
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cliVersion, parseAuthMode, type AuthMode, type Runner } from "../src/claude.js";
import { isRuleId, RULE_IDS, type RuleId } from "../src/schema.js";
import { caseSetHash, loadCases, type Case, type CaseSet } from "./cases.js";
import { CONFIGS, isConfigId, runConfig, type ConfigId, type Outcome } from "./configs.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export interface HarnessOptions {
  config: ConfigId;
  set: CaseSet;
  rules: RuleId[];
  repeats: number;
  concurrency: number;
  runId: string;
  casesDir: string;
  rulesDir: string;
  resultsDir: string;
  mode: AuthMode;
  model: string;
  effort: string;
  maxBudgetUsdPerCall: number;
  timeoutMs: number;
  maxAttempts: number;
  /** Required for the test set, which is run once (plan section 7). */
  frozenRun: boolean;
  runner?: Runner;
  cliVersion?: string;
  log?: (line: string) => void;
}

export interface RunMeta {
  run_id: string;
  config: ConfigId;
  set: CaseSet;
  rules: RuleId[];
  repeats: number;
  mode: AuthMode;
  model: string;
  effort: string;
  cli_version: string;
  max_budget_usd_per_call: number;
  timeout_ms: number;
  cases_dir: string;
  case_count: number;
  case_set_hash: string;
  scorer_hash: string;
  git_commit: string | null;
  started_at: string;
}

/** Files whose content decides a score. Recorded so a score is never silently produced by different code. */
const SCORER_FILES = ["eval/score.ts", "eval/stats.ts", "eval/cases.ts", "src/parse.ts", "src/diff.ts"];

export async function scorerHash(root = ROOT): Promise<string> {
  const h = createHash("sha256");
  for (const f of SCORER_FILES) h.update(f).update("\0").update(await readFile(join(root, f))).update("\0");
  return h.digest("hex");
}

function gitCommit(): string | null {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

export const outcomeKey = (caseId: string, repeat: number) => `${caseId}#${repeat}`;
const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, "_");

export async function readOutcomes(runDir: string): Promise<Outcome[]> {
  try {
    return (await readFile(join(runDir, "outcomes.jsonl"), "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Outcome);
  } catch {
    return [];
  }
}

/** Runs a pool of async jobs, at most `limit` at a time. */
async function pool<T>(items: T[], limit: number, job: (item: T) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) await job(items[next++]!);
  });
  await Promise.all(workers);
}

export async function runHarness(o: HarnessOptions): Promise<{ runDir: string; meta: RunMeta; outcomes: Outcome[]; cases: Case[] }> {
  const log = o.log ?? ((l: string) => console.error(l));
  if (!CONFIGS[o.config].implemented) throw new Error(`Configuration ${o.config} is not built yet: ${CONFIGS[o.config].about}.`);
  if (o.set === "test" && !o.frozenRun) {
    throw new Error("The test set is run once, in milestone 4, on all frozen configurations. Pass --frozen-run only for that run.");
  }
  const cases = await loadCases(o.casesDir, o.set, o.rules);
  if (cases.length === 0) throw new Error(`No ${o.set} cases for ${o.rules.join(", ")} under ${o.casesDir}.`);

  const runDir = join(o.resultsDir, "runs", o.runId);
  await mkdir(join(runDir, "raw"), { recursive: true });
  const meta: RunMeta = {
    run_id: o.runId,
    config: o.config,
    set: o.set,
    rules: o.rules,
    repeats: o.repeats,
    mode: o.mode,
    model: o.model,
    effort: o.effort,
    cli_version: o.cliVersion ?? (await cliVersion()),
    max_budget_usd_per_call: o.maxBudgetUsdPerCall,
    timeout_ms: o.timeoutMs,
    cases_dir: o.casesDir,
    case_count: cases.length,
    case_set_hash: await caseSetHash(o.casesDir, cases),
    scorer_hash: await scorerHash(),
    git_commit: gitCommit(),
    started_at: new Date().toISOString(),
  };

  const metaPath = join(runDir, "meta.json");
  try {
    const prev = JSON.parse(await readFile(metaPath, "utf8")) as RunMeta;
    const fields = ["config", "set", "rules", "repeats", "mode", "model", "effort", "cli_version", "case_set_hash"] as const;
    const differ = fields.filter((k) => JSON.stringify(prev[k]) !== JSON.stringify(meta[k]));
    if (differ.length) throw new Error(`Run ${o.runId} exists with different ${differ.join(", ")}. Use a new --run-id.`);
    meta.started_at = prev.started_at;
    log(`resuming run ${o.runId}`);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    await writeFile(metaPath, JSON.stringify(meta, null, 2) + "\n");
  }

  const previous = await readOutcomes(runDir);
  const done = new Set(previous.filter((x) => x.ok).map((x) => outcomeKey(x.caseId, x.repeat)));
  const attempts = new Map<string, number>();
  for (const x of previous) attempts.set(outcomeKey(x.caseId, x.repeat), Math.max(attempts.get(outcomeKey(x.caseId, x.repeat)) ?? 0, x.attempt));

  const jobs: { c: Case; repeat: number }[] = [];
  for (let repeat = 1; repeat <= o.repeats; repeat++)
    for (const c of cases) {
      const key = outcomeKey(c.id, repeat);
      if (!done.has(key) && (attempts.get(key) ?? 0) < o.maxAttempts) jobs.push({ c, repeat });
    }
  log(`${o.config} on ${cases.length} ${o.set} cases × ${o.repeats}: ${jobs.length} to run, ${done.size} already done`);

  let finished = 0;
  await pool(jobs, o.concurrency, async ({ c, repeat }) => {
    const key = outcomeKey(c.id, repeat);
    const attempt = (attempts.get(key) ?? 0) + 1;
    const { outcome, raw } = await runConfig(o.config, c, repeat, attempt, {
      mode: o.mode,
      model: o.model,
      effort: o.effort,
      maxBudgetUsdPerCall: o.maxBudgetUsdPerCall,
      timeoutMs: o.timeoutMs,
      rulesDir: o.rulesDir,
      rules: o.rules,
      runner: o.runner,
    });
    const rawDir = join(runDir, "raw", safe(c.id));
    await mkdir(rawDir, { recursive: true });
    await Promise.all(raw.map((r, i) => writeFile(join(rawDir, `r${repeat}-a${attempt}-call${i + 1}.json`), r)));
    await appendFile(join(runDir, "outcomes.jsonl"), JSON.stringify(outcome) + "\n");
    finished++;
    log(`[${finished}/${jobs.length}] ${key} ${outcome.ok ? `${outcome.findings.length} finding(s)` : `failed: ${outcome.failure}`}`);
  });

  return { runDir, meta, outcomes: await readOutcomes(runDir), cases };
}

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
}

async function main() {
  const config = arg("config");
  if (!config || !isConfigId(config)) throw new Error(`--config must be one of ${Object.keys(CONFIGS).join(", ")}`);
  const set = arg("set", "dev");
  if (set !== "dev" && set !== "test") throw new Error("--set must be dev or test");
  const rules = (arg("rules", RULE_IDS.join(",")) ?? "").split(",").filter(Boolean);
  const bad = rules.filter((r) => !isRuleId(r));
  if (bad.length) throw new Error(`unknown rules: ${bad.join(", ")}`);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const { runDir, outcomes } = await runHarness({
    config,
    set,
    rules: rules as RuleId[],
    repeats: Number(arg("repeats", "3")),
    concurrency: Number(arg("concurrency", "4")),
    runId: arg("run-id", `${stamp}-${config}-${set}`)!,
    casesDir: resolve(arg("cases-dir", join(ROOT, "eval", "cases"))!),
    rulesDir: resolve(arg("rules-dir", join(ROOT, "rules"))!),
    resultsDir: resolve(arg("results-dir", join(ROOT, "results"))!),
    mode: parseAuthMode(process.env.MPR_AUTH_MODE),
    model: arg("model", process.env.MPR_MODEL || "claude-sonnet-5-5")!,
    effort: arg("effort", process.env.MPR_EFFORT || "medium")!,
    maxBudgetUsdPerCall: Number(arg("budget-per-call", "0.5")),
    timeoutMs: Number(arg("timeout-ms", "300000")),
    maxAttempts: Number(arg("max-attempts", "3")),
    frozenRun: process.argv.includes("--frozen-run"),
  });
  const failed = outcomes.filter((x) => !x.ok).length;
  console.log(`run directory: ${runDir}\noutcomes: ${outcomes.length} (${failed} failed attempts)\nnext: npm run eval:score -- ${runDir}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
