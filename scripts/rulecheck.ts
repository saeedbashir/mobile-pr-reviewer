/**
 * The rule check for v0.3.0 (docs/rule-check-v030.md). Reviews a published
 * list of pull requests with all nine rules, as the Action would, one review
 * each, in batches of 20. Results go under results/runs/rulecheck-v030/, which
 * is git-ignored; the distinct findings and labels are published when it ends.
 *
 *   MPR_AUTH_MODE=subscription npm run rulecheck -- run [--check=v030|errv2]
 *       Reviews every batch not yet finished, in order, and stops at the spend
 *       limit. A usage limit pauses it; run it again and it carries on.
 *   npm run rulecheck -- status
 *       Reviews, failures, cost and distinct findings per rule.
 *   npm run rulecheck -- findings
 *       Writes the distinct findings, with code context, to the run folder for labelling.
 */
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { listHash } from "../eval/bugfix.js";
import { distinctFindings } from "../eval/bugfix-fresh.js";
import { ACTION_DEFAULTS as D, afterAttempt, Paused, runReviews, type ReviewJob, type Target } from "../eval/bugfix-run.js";
import type { Case } from "../eval/cases.js";
import { runConfig, type Outcome } from "../eval/configs.js";
import { batchOf, BATCHES_PER_GROUP } from "../eval/newcheck.js";
import { readOutcomes } from "../eval/run.js";
import { cliVersion, parseAuthMode } from "../src/claude.js";
import { VERSION_1_RULES } from "../src/rules.js";
import { RULE_IDS, type RuleId } from "../src/schema.js";
import { selectAt } from "./bugfix-repo.js";
import { localCopy } from "./bugfix-store.js";
import type { GroupList } from "./newcheck-plan.js";
import { prefetch, withRetries } from "./prefetch.js";

const ROOT = resolve(import.meta.dirname, "..");
/**
 * Each check has its own published list, rules and spend limit.
 * v030: docs/rule-check-v030.md. errv2: docs/rule-check-err-swallowed-v2.md.
 */
const CHECKS = {
  v030: { list: "list-v030.json", rules: RULE_IDS.filter((r) => r !== "IAP-UNVERIFIED-UNLOCK") as RuleId[], spend: 30 },
  errv2: { list: "list-errv2.json", rules: [...VERSION_1_RULES, "ERR-SWALLOWED"] as RuleId[], spend: 30 },
} as const;
const which = (process.argv.find((a) => a.startsWith("--check="))?.slice(8) ?? "v030") as keyof typeof CHECKS;
if (!(which in CHECKS)) throw new Error(`unknown check: ${which}`);
const LIST = join(ROOT, "eval", "rulecheck", CHECKS[which].list);
const RUN = join(ROOT, "results", "runs", `rulecheck-${which}`);
export const RULES: RuleId[] = [...CHECKS[which].rules];
export const SPEND_LIMIT_USD: number = CHECKS[which].spend;

const batchDir = (batch: number) => join(RUN, `batch${batch}`);
const isDone = (o: Outcome | undefined) => o !== undefined && afterAttempt(o, []) === "done";

async function list(): Promise<{ list: GroupList; hash: string }> {
  const text = await readFile(LIST, "utf8");
  const parsed = JSON.parse(text) as GroupList;
  return { list: parsed, hash: listHash(parsed) };
}

const targetsOf = (l: GroupList, batch: number): Target[] =>
  batchOf(l.projects, batch).map(({ repo, pull }) => ({ id: `${repo}#${pull.number}`, repo, pr: pull.number, base: pull.base, head: pull.head }));

async function state() {
  const { list: l, hash } = await list();
  const batches = [];
  for (let b = 1; b <= BATCHES_PER_GROUP; b++) {
    const targets = targetsOf(l, b);
    const outcomes = await readOutcomes(batchDir(b));
    const last = (id: string) => outcomes.filter((o) => o.caseId === id).sort((a, x) => a.attempt - x.attempt).at(-1);
    batches.push({ batch: b, targets, outcomes, finished: targets.every((t) => isDone(last(t.id))) });
  }
  const cost = batches.flatMap((b) => b.outcomes).reduce((s, o) => s + o.calls.reduce((c, k) => c + k.costUsd, 0), 0);
  return { l, hash, batches, cost };
}

async function run(): Promise<void> {
  const mode = parseAuthMode(process.env.MPR_AUTH_MODE);
  const rulesDir = join(ROOT, "rules");
  const settings = { ...D, mode, rules: RULES, cli: await cliVersion() };
  const { hash, batches, cost } = await state();
  let spent = cost;
  for (const b of batches) {
    if (b.finished) continue;
    if (spent >= SPEND_LIMIT_USD) {
      console.log(`Spend limit reached (${spent.toFixed(2)} of ${SPEND_LIMIT_USD} USD). Stopping before batch ${b.batch}.`);
      return;
    }
    console.log(`Batch ${b.batch}: ${b.targets.length} pull requests, one review each, rules ${RULES.join(",")}.`);
    const review = async ({ target, repeat, attempt }: ReviewJob): Promise<{ outcome: Outcome; raw: string[] } | null> => {
      const dir = await withRetries(() => localCopy(target.repo, [target.base, target.head]));
      if (!dir) return null;
      await withRetries(() => prefetch(dir, target.base, target.head, RULES));
      const { files } = await selectAt(dir, target.base, target.head, RULES, D.max_files);
      const c = { id: target.id, set: "test", meta: { expected: [], lookalikes: [] }, files } as unknown as Case;
      return runConfig(D.config, c, repeat, attempt, {
        mode, model: D.model, effort: D.effort, maxBudgetUsdPerCall: D.max_budget_usd_per_call, timeoutMs: D.timeout_ms,
        rulesDir, rules: RULES, innerConcurrency: 1, tokenBudget: { limit: D.max_run_tokens, used: 0 }, keepPartial: true,
      });
    };
    try {
      await runReviews({ dir: batchDir(b.batch), targets: b.targets, repeats: 1, settings: { ...settings, list: hash, batch: b.batch }, review });
    } catch (e) {
      if (!(e instanceof Paused)) throw e;
      console.error(e.message);
      process.exitCode = 2;
      return;
    }
    spent = (await state()).cost;
    console.log(`Batch ${b.batch} done. Spent so far: ${spent.toFixed(2)} USD.`);
  }
  await status();
}

async function status(): Promise<void> {
  const { batches, cost } = await state();
  const done = batches.filter((b) => b.finished);
  const targets = done.flatMap((b) => b.targets);
  const outcomes = done.flatMap((b) => b.outcomes);
  const failed = targets.filter((t) => !outcomes.some((o) => o.caseId === t.id && o.ok));
  const distinct = distinctFindings(targets, outcomes);
  const per: Record<string, number> = {};
  for (const d of distinct) per[d.rule] = (per[d.rule] ?? 0) + 1;
  console.log(`Batches finished: ${done.map((b) => b.batch).join(", ") || "none"}. Pull requests reviewed: ${targets.length - failed.length}, failed: ${failed.length}.`);
  console.log(`Cost: ${cost.toFixed(2)} USD. Distinct findings: ${distinct.length} ${JSON.stringify(per)}`);
}

/** The distinct findings with the code around them, for labelling. Written to the git-ignored run folder. */
async function findings(): Promise<void> {
  const { batches } = await state();
  const done = batches.filter((b) => b.finished);
  const targets = done.flatMap((b) => b.targets);
  const distinct = distinctFindings(targets, done.flatMap((b) => b.outcomes));
  const out = [];
  for (const d of distinct) {
    const t = targets.find((x) => x.id === d.target)!;
    const dir = await localCopy(t.repo, [t.base, t.head]);
    const { files } = dir ? await selectAt(dir, t.base, t.head, RULES, D.max_files) : { files: [] };
    const head = files.find((f) => f.path === d.finding.file)?.head ?? "";
    const lines = head.split("\n");
    const from = Math.max(0, d.finding.line_start - 40);
    const to = Math.min(lines.length, d.finding.line_end + 40);
    out.push({ ...d, context: lines.slice(from, to).map((l, i) => `${from + i + 1}: ${l}`).join("\n") });
  }
  await writeFile(join(RUN, "distinct.json"), JSON.stringify(out, null, 2));
  console.log(`${out.length} distinct finding(s) written to ${join(RUN, "distinct.json")}`);
}

const cmd = process.argv[2];
if (cmd === "run") await run();
else if (cmd === "status") await status();
else if (cmd === "findings") await findings();
else throw new Error("usage: npm run rulecheck -- run | status | findings");
