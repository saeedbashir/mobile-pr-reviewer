/**
 * Runs and labels the new-project check's reviews (docs/new-project-check.md,
 * sections 4 to 6). Everything is saved under results/runs/newcheck/, which is
 * git-ignored, and published once when the check ends.
 *
 *   MPR_AUTH_MODE=subscription npm run newcheck:review -- run --group 1 --batch 1
 *       Reviews the batch's 20 pull requests, one at a time, as the Action would.
 *       It refuses to start until the batches before it are finished and every
 *       finding so far is labelled, and stops for good after a clear problem.
 *       A usage limit pauses it; run it again and it carries on.
 *   npm run newcheck:review -- label
 *       The owner labels each new distinct finding, in their own terminal.
 *       No AI label exists. A false finding needs a cause.
 *   npm run newcheck:review -- status
 *       Counts only: reviews, failures, cost, findings, labels and the next step.
 */
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { listHash } from "../eval/bugfix.js";
import { distinctFindings, type Distinct } from "../eval/bugfix-fresh.js";
import { ACTION_DEFAULTS as D, afterAttempt, Paused, runReviews, type ReviewJob, type Target } from "../eval/bugfix-run.js";
import type { Case } from "../eval/cases.js";
import { runConfig, type Outcome } from "../eval/configs.js";
import {
  batchBlocker, batchOf, BATCHES_PER_GROUP, clearProblem, GROUPS, judgedOf, needsGroup2, OwnerLabel, type Progress,
} from "../eval/newcheck.js";
import { readOutcomes } from "../eval/run.js";
import { cliVersion, parseAuthMode } from "../src/claude.js";
import { VERSION_1_RULES } from "../src/rules.js";
import { intArg } from "./args.js";
import { git, selectAt } from "./bugfix-repo.js";
import { askOwner, localCopy, readJson, writeJson } from "./bugfix-store.js";
import {
  candidateRules, codeVersion, publishedList, requirePlan, rulesHash, RUN, startedFile, type GroupList,
} from "./newcheck-plan.js";
import { prefetch, withRetries } from "./prefetch.js";

const rules = [...VERSION_1_RULES];
const LABELS_FILE = join(RUN, "labels.jsonl");
/** Everything that decides how a pull request is reviewed. A change between batches stops the check. */
const REVIEW_CODE = [
  "src", "eval/configs.ts", "eval/bugfix-run.ts", "eval/run.ts", "eval/newcheck.ts", "eval/bugfix-fresh.ts",
  "scripts/newcheck-review.ts", "scripts/newcheck-plan.ts", "scripts/bugfix-repo.ts", "scripts/bugfix-store.ts",
  "scripts/prefetch.ts", "scripts/github.ts", "package.json", "package-lock.json",
];
const batchDir = (group: number, batch: number) => join(RUN, `group${group}-batch${batch}`);
const targetsOf = (list: GroupList, batch: number): Target[] =>
  batchOf(list.projects, batch).map(({ repo, pull }) => ({ id: `${repo}#${pull.number}`, repo, pr: pull.number, base: pull.base, head: pull.head }));

async function readLabels(): Promise<OwnerLabel[]> {
  let text = "";
  try {
    text = await readFile(LABELS_FILE, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  return text.split("\n").filter(Boolean).map((l) => OwnerLabel.parse(JSON.parse(l)));
}

const isDone = (o: Outcome | undefined) => o !== undefined && afterAttempt(o, []) === "done";

interface Batch {
  group: number;
  batch: number;
  targets: Target[];
  outcomes: Outcome[];
  finished: boolean;
}

/** Every batch of the published groups, with what has been saved for it. */
async function batches(): Promise<{ lists: Map<number, GroupList>; all: Batch[] }> {
  const lists = new Map<number, GroupList>();
  const all: Batch[] = [];
  for (let group = 1; group <= GROUPS; group++) {
    if (!(await readJson(startedFile(group))) && group > 1) break;
    let list: GroupList;
    try {
      list = (await publishedList(group)).list;
    } catch (e) {
      if (group === 1) throw e;
      break;
    }
    lists.set(group, list);
    for (let batch = 1; batch <= BATCHES_PER_GROUP; batch++) {
      const targets = targetsOf(list, batch);
      const outcomes = await readOutcomes(batchDir(group, batch));
      const last = (id: string) => outcomes.filter((o) => o.caseId === id).sort((a, b) => a.attempt - b.attempt).at(-1);
      all.push({ group, batch, targets, outcomes, finished: targets.every((t) => isDone(last(t.id))) });
    }
  }
  return { lists, all };
}

async function progress(): Promise<{ p: Progress; distinct: Distinct[]; all: Batch[]; lists: Map<number, GroupList> }> {
  const { lists, all } = await batches();
  const done = all.filter((b) => b.finished);
  const distinct = distinctFindings(done.flatMap((b) => b.targets), done.flatMap((b) => b.outcomes));
  const finished: Record<number, number[]> = {};
  for (const b of done) (finished[b.group] ??= []).push(b.batch);
  return { p: { finished, findings: distinct.map((d) => d.key), labels: await readLabels() }, distinct, all, lists };
}

async function run(group: number, batch: number): Promise<void> {
  await requirePlan(REVIEW_CODE);
  const { list, hash } = await publishedList(group);
  const { p } = await progress();
  // A batch that was started and paused carries on; a new one must be allowed to start.
  const resuming = (await readOutcomes(batchDir(group, batch))).length > 0 && !(p.finished[group] ?? []).includes(batch);
  const blocker = resuming ? null : batchBlocker(group, batch, p);
  if (blocker) throw new Error(blocker);

  const mode = parseAuthMode(process.env.MPR_AUTH_MODE);
  const rulesDir = await candidateRules();
  // The same for every batch of every group. Only the list differs between groups.
  const resolved = { ...D, mode, rules, cli: await cliVersion(), rules_hash: await rulesHash(rulesDir), code: await codeVersion(REVIEW_CODE) };
  for (let g = 1; g <= GROUPS; g++) {
    const s = await readJson<{ settings: unknown }>(startedFile(g));
    if (s && listHash(s.settings) !== listHash(resolved)) throw new Error(`the review settings or code differ from group ${g}'s, so this stops (section 1: nothing changes during the check)`);
  }
  if (!(await readJson(startedFile(group)))) await writeJson(startedFile(group), { group, list: hash, settings: resolved, at: new Date().toISOString() });

  const targets = targetsOf(list, batch);
  console.log(`Group ${group}, batch ${batch}: ${targets.length} pull requests, one review each. Rules hash ${resolved.rules_hash}.`);
  const review = async ({ target, repeat, attempt }: ReviewJob): Promise<{ outcome: Outcome; raw: string[] } | null> => {
    const dir = await withRetries(() => localCopy(target.repo, [target.base, target.head]));
    if (!dir) return null;
    await withRetries(() => prefetch(dir, target.base, target.head, rules));
    const { files } = await selectAt(dir, target.base, target.head, rules, D.max_files);
    const c = { id: target.id, set: "test", meta: { expected: [], lookalikes: [] }, files } as unknown as Case;
    return runConfig(D.config, c, repeat, attempt, {
      mode, model: D.model, effort: D.effort, maxBudgetUsdPerCall: D.max_budget_usd_per_call, timeoutMs: D.timeout_ms,
      rulesDir, rules, innerConcurrency: 1, tokenBudget: { limit: D.max_run_tokens, used: 0 }, keepPartial: true,
    });
  };
  try {
    await runReviews({ dir: batchDir(group, batch), targets, repeats: 1, settings: { ...resolved, list: hash, group, batch }, review });
  } catch (e) {
    if (!(e instanceof Paused)) throw e;
    console.error(e.message);
    process.exitCode = 2;
    return;
  }
  await status();
  console.log("\nNext: the owner labels the new findings with `npm run newcheck:review -- label`, before anyone else sees them.");
}

function context(text: string, from: number, to: number): string {
  const lines = text.split("\n");
  const out: string[] = [];
  for (let n = Math.max(1, from - 12); n <= Math.min(lines.length, to + 12); n++) out.push(`${n >= from && n <= to ? ">" : " "}${String(n).padStart(5)}  ${lines[n - 1]}`);
  return out.join("\n");
}

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

async function label(): Promise<void> {
  if (!process.stdin.isTTY) throw new Error("run this in your own terminal: the labels must be yours");
  const { distinct, all, p } = await progress();
  const batchOfTarget = new Map(all.flatMap((b) => b.targets.map((t) => [t.id, b] as const)));
  const todo = distinct.filter((d) => !p.labels.some((l) => l.key === d.key));
  console.log(`${distinct.length} distinct finding(s) so far, ${todo.length} to label. No AI label exists for any of them.`);
  await mkdir(dirname(LABELS_FILE), { recursive: true });
  for (const [i, d] of todo.entries()) {
    const b = batchOfTarget.get(d.target)!;
    const t = b.targets.find((x) => x.id === d.target)!;
    const f = d.finding;
    const url = `https://github.com/${t.repo}`;
    console.log(`\n${"=".repeat(90)}\n[${i + 1}/${todo.length}] ${d.rule}  ${d.target}${d.alsoIn.length ? ` (also in ${d.alsoIn.join(", ")})` : ""}`);
    console.log(`${url}/pull/${t.pr}/files\n${url}/blob/${t.head}/${encodeURI(f.file)}#L${f.line_start}-L${f.line_end}\n`);
    const dir = await localCopy(t.repo, [t.head]);
    if (dir) console.log(context(await git(dir, ["show", `${t.head}:${f.file}`]), f.line_start, f.line_end));
    console.log(`\nThe reviewer says: ${f.explanation}`);
    if (f.suggested_fix) console.log(`Its suggested fix: ${f.suggested_fix}`);
    console.log("\n[t]rue: a realistic defect at this place, which the rule covers");
    console.log("[p]lausible: it depends on something you cannot establish from the pull request or the repository at that commit");
    console.log("[f]alse: anything else, including a real bug that the rule does not cover");
    const a = await askOwner("\n[t]rue  [p]lausible  [f]alse  [s]kip  [q]uit > ", ["t", "p", "f", "s", "q"] as const);
    if (a === "q") break;
    if (a === "s") continue;
    const entry: Record<string, unknown> = { key: d.key, label: a === "t" ? "true" : a === "p" ? "plausible" : "false" };
    if (a === "f") {
      let cause = "";
      while (!cause) cause = await ask("Cause: why is it false? Write it before comparing it with others (no source code: it is published) > ");
      entry.cause = cause;
      entry.real_bug = (await askOwner("Is it a real bug that the rule does not cover? [y/n] > ", ["y", "n"] as const)) === "y";
      const earlier = p.labels.filter((l) => l.label === "false");
      if (earlier.length) {
        console.log("\nEarlier false findings and their causes:");
        earlier.forEach((l, n) => console.log(`  ${n + 1}. ${l.cause}`));
        const pick = await askOwner(`Does this one have the same cause as one of them? [number, or n] > `, ["n", ...earlier.map((_, n) => String(n + 1))]);
        if (pick !== "n") entry.same_cause_as = earlier[Number(pick) - 1]!.key;
      }
    }
    const note = await ask("Note (optional, no source code: it is published) > ");
    if (note) entry.note = note;
    const saved = OwnerLabel.parse({ ...entry, group: b.group, batch: b.batch, at: new Date().toISOString() });
    await appendFile(LABELS_FILE, JSON.stringify(saved) + "\n");
    p.labels.push(saved);
  }
  await status();
}

async function status(): Promise<void> {
  const { p, distinct, all } = await progress();
  const judged = judgedOf(p.labels);
  for (const b of all.filter((x) => x.outcomes.length)) {
    const ids = new Set(b.targets.map((t) => t.id));
    const mine = b.outcomes.filter((o) => ids.has(o.caseId));
    const last = b.targets.map((t) => mine.filter((o) => o.caseId === t.id).sort((x, y) => x.attempt - y.attempt).at(-1));
    const ok = last.filter((o) => o?.ok).length;
    const failed = last.filter((o) => isDone(o) && !o!.ok).length;
    const cost = mine.reduce((s, o) => s + o.costUsd, 0);
    console.log(`Group ${b.group}, batch ${b.batch}: ${ok} reviewed, ${failed} failed, ${b.targets.length - ok - failed} to go; ${cost.toFixed(2)} USD`);
  }
  const labelled = distinct.filter((d) => judged.has(d.key)).map((d) => judged.get(d.key)!);
  const n = (l: string) => labelled.filter((x) => x.label === l).length;
  console.log(`Distinct findings: ${distinct.length}; labelled ${labelled.length} (true ${n("true")}, plausible ${n("plausible")}, false ${n("false")}).`);
  if (labelled.length === distinct.length) {
    const problem = clearProblem(labelled);
    if (problem) return void console.log(`CLEAR PROBLEM: ${problem}. The check stops, and there is no release with these rules.`);
  }
  for (let g = 1; g <= GROUPS; g++)
    for (let b = 1; b <= BATCHES_PER_GROUP; b++)
      if (batchBlocker(g, b, p) === null) return void console.log(`Next allowed: group ${g}, batch ${b}, with the owner's approval.`);
  const group1Done = (p.finished[1] ?? []).length === BATCHES_PER_GROUP;
  if (group1Done && !needsGroup2(labelled, true) && labelled.length === distinct.length) console.log("Group 1 is finished and group 2 is not needed.");
  else console.log("Nothing can start yet: see above.");
}

const command = process.argv[2];
if (command === "run") await run(intArg("group", 0), intArg("batch", 0));
else if (command === "label") await label();
else if (command === "status") await status();
else throw new Error("usage: npm run newcheck:review -- run --group <g> --batch <b> | label | status");
