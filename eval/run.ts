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
import { appendFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cliVersion, NON_RETRYABLE, parseAuthMode, type AuthMode, type FailureKind, type Runner } from "../src/claude.js";
import { allTokens } from "../src/cost.js";
import { VERSION_1_RULES } from "../src/rules.js";
import { isRuleId, type RuleId } from "../src/schema.js";
import { caseSetHash, loadCases, type Case, type CaseSet } from "./cases.js";
import { CONFIGS, isConfigId, runConfig, type ConfigId, type Outcome } from "./configs.js";
import { intArg, positiveArg } from "../scripts/args.js";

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
  /**
   * Stop starting new work once the run's input plus output tokens pass this.
   * The spend limit that works: --max-budget-usd only marks a call over budget
   * after the model has done the work (docs/adr/0002). It is checked before
   * each job, so a run can overshoot by up to `concurrency` calls.
   */
  maxRunTokens: number;
  /** The signed freeze tag for this set, recorded with the run. */
  freezeTag?: string;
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
  /** Hash of the rule files this configuration reads; null for B0, which reads none. */
  rules_hash: string | null;
  git_commit: string | null;
  /** True if the working tree had uncommitted changes, so git_commit alone cannot reproduce the run. */
  git_dirty: boolean | null;
  freeze_tag: string | null;
  freeze_commit: string | null;
  started_at: string;
}

/** Files whose content decides a score. Recorded so a score is never silently produced by different code. */
const SCORER_FILES = [
  "eval/score.ts",
  "eval/stats.ts",
  "eval/cases.ts",
  "eval/configs.ts",
  "src/parse.ts",
  "src/diff.ts",
  "src/grounding.ts",
  "src/cost.ts",
];

export async function scorerHash(root = ROOT): Promise<string> {
  const h = createHash("sha256");
  for (const f of SCORER_FILES) h.update(f).update("\0").update(await readFile(join(root, f))).update("\0");
  return h.digest("hex");
}

function git(args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

async function rulesHash(rulesDir: string, rules: RuleId[]): Promise<string> {
  const h = createHash("sha256");
  const names = new Set(rules.map((r) => `${r.toLowerCase()}.md`));
  let files: string[] = [];
  try {
    files = (await readdir(rulesDir)).filter((f) => names.has(f)).sort();
  } catch {
    // no rules folder: the hash says so
  }
  for (const f of files) h.update(f).update("\0").update(await readFile(join(rulesDir, f))).update("\0");
  return h.digest("hex");
}

export const outcomeKey = (caseId: string, repeat: number) => `${caseId}#${repeat}`;
const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, "_");

/**
 * Reads outcomes line by line. A damaged last line (a crash mid-append) is
 * skipped with a warning; a damaged line anywhere else is an error, because
 * silently losing finished work would make a resume pay for it again.
 */
export async function readOutcomes(runDir: string, warn: (m: string) => void = console.error): Promise<Outcome[]> {
  let text: string;
  try {
    text = await readFile(join(runDir, "outcomes.jsonl"), "utf8");
  } catch {
    return [];
  }
  const lines = text.split("\n");
  const out: Outcome[] = [];
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    try {
      out.push(JSON.parse(line) as Outcome);
    } catch {
      const isLast = lines.slice(i + 1).every((l) => !l.trim());
      if (!isLast) throw new Error(`${runDir}/outcomes.jsonl line ${i + 1} is damaged and is not the last line`);
      warn(`${runDir}/outcomes.jsonl: skipping a damaged last line (an interrupted write); that work will run again`);
    }
  });
  return out;
}

/**
 * Before a resume appends anything, cut a damaged last line off the file.
 * Otherwise the next append would turn it into a middle line, and every later
 * read would refuse the file.
 */
export async function repairOutcomes(runDir: string, warn: (m: string) => void = console.error): Promise<void> {
  const path = join(runDir, "outcomes.jsonl");
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch {
    return;
  }
  const lines = text.split("\n").filter((l) => l.trim());
  const last = lines.at(-1);
  if (last === undefined) return;
  try {
    JSON.parse(last);
    if (!text.endsWith("\n")) await writeFile(path, lines.join("\n") + "\n");
  } catch {
    warn(`${path}: removing a damaged last line (an interrupted write); that work will run again`);
    await writeFile(path, lines.slice(0, -1).map((l) => l + "\n").join(""));
  }
}

async function appendOutcome(runDir: string, outcome: Outcome) {
  await appendFile(join(runDir, "outcomes.jsonl"), JSON.stringify(outcome) + "\n");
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
    rules_hash: o.config === "B0" ? null : await rulesHash(o.rulesDir, o.rules),
    git_commit: git(["rev-parse", "HEAD"]),
    git_dirty: (() => {
      const s = git(["status", "--porcelain", "--untracked-files=no"]);
      return s === null ? null : s.length > 0;
    })(),
    freeze_tag: o.freezeTag ?? null,
    // Only a tag whose signature verifies counts as the freeze (plan section 7).
    freeze_commit: o.freezeTag && git(["tag", "-v", o.freezeTag]) !== null ? git(["rev-list", "-n", "1", o.freezeTag]) : null,
    started_at: new Date().toISOString(),
  };
  if (o.set === "test" && !meta.freeze_commit) {
    throw new Error("A test-set run must name the freeze tag with --freeze-tag, and its signature must verify (git tag -v).");
  }
  if (o.freezeTag && !meta.freeze_commit) throw new Error(`Tag ${o.freezeTag} is missing or its signature does not verify.`);

  const metaPath = join(runDir, "meta.json");
  try {
    const prev = JSON.parse(await readFile(metaPath, "utf8")) as RunMeta;
    const fields = [
      "config",
      "set",
      "rules",
      "repeats",
      "mode",
      "model",
      "effort",
      "cli_version",
      "case_set_hash",
      "rules_hash",
      "max_budget_usd_per_call",
      "timeout_ms",
    ] as const;
    const differ = fields.filter((k) => JSON.stringify(prev[k]) !== JSON.stringify(meta[k]));
    if (differ.length) throw new Error(`Run ${o.runId} exists with different ${differ.join(", ")}. Use a new --run-id.`);
    meta.started_at = prev.started_at;
    log(`resuming run ${o.runId}`);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    await writeFile(metaPath, JSON.stringify(meta, null, 2) + "\n");
  }

  await repairOutcomes(runDir, log);
  const previous = await readOutcomes(runDir, log);
  // Done: succeeded, or failed in a way a retry would only repeat (and pay for again).
  // A credential mismatch is not done: the run stops on it, and after the environment
  // is fixed a resume must run the case again.
  const done = new Set(
    previous
      .filter((x) => x.ok || (NON_RETRYABLE.has(x.failure as FailureKind) && x.failure !== "auth-mismatch"))
      .map((x) => outcomeKey(x.caseId, x.repeat)),
  );
  let tokensSoFar = previous.reduce((a, x) => a + x.calls.reduce((b, c) => b + allTokens(c.usage), 0), 0);
  let stoppedForTokens = false;
  let stoppedForAuth = false;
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
    if (stoppedForAuth) return;
    if (tokensSoFar >= o.maxRunTokens) {
      if (!stoppedForTokens) log(`stopping: ${tokensSoFar} tokens reached the run's cap of ${o.maxRunTokens}; raise --max-run-tokens and resume to continue`);
      stoppedForTokens = true;
      return;
    }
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
    await appendOutcome(runDir, outcome);
    if (outcome.failure === "auth-mismatch") {
      stoppedForAuth = true;
      // Every later call would run under the same wrong credential: stop the run.
      throw new Error(`${key}: a call ran under a credential that does not match ${o.mode} mode; the run is stopped. Fix the environment and resume.`);
    }
    tokensSoFar += outcome.calls.reduce((b, x) => b + allTokens(x.usage), 0);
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
  // Default: the version 1 rules. Others (in development, or deferred) are named explicitly.
  const rules = (arg("rules", VERSION_1_RULES.join(",")) ?? "").split(",").filter(Boolean);
  const bad = rules.filter((r) => !isRuleId(r));
  if (bad.length) throw new Error(`unknown rules: ${bad.join(", ")}`);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const { runDir, outcomes } = await runHarness({
    config,
    set,
    rules: rules as RuleId[],
    repeats: intArg("repeats", 3),
    concurrency: intArg("concurrency", 4),
    runId: arg("run-id", `${stamp}-${config}-${set}`)!,
    casesDir: resolve(arg("cases-dir", join(ROOT, "eval", "cases"))!),
    rulesDir: resolve(arg("rules-dir", join(ROOT, "rules"))!),
    resultsDir: resolve(arg("results-dir", join(ROOT, "results"))!),
    mode: parseAuthMode(process.env.MPR_AUTH_MODE),
    model: arg("model", process.env.MPR_MODEL || "claude-sonnet-5-5")!,
    effort: arg("effort", process.env.MPR_EFFORT || "medium")!,
    // A backstop only (the CLI prices calls at several times list price and discards a marked call); --max-run-tokens is the limit.
    maxBudgetUsdPerCall: positiveArg("budget-per-call", 5),
    timeoutMs: intArg("timeout-ms", 300_000),
    maxAttempts: intArg("max-attempts", 3),
    // About 2 million tokens: some 40 to 100 development cases at observed sizes. Raise it deliberately.
    maxRunTokens: intArg("max-run-tokens", 2_000_000),
    freezeTag: arg("freeze-tag"),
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
