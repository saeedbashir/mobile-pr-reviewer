/**
 * The false-alarm test on new pull requests (protocol section 7).
 *
 *   npm run bugfix:fresh -- pick
 *       Four weeks or more after v2-rules-frozen. Writes eval/bugfix/fresh-prs.json, once,
 *       and prints the hash to sign.
 *   MPR_AUTH_MODE=subscription npm run bugfix:fresh -- run
 *       Reviews each one once. If a usage limit pauses it, run it again and it carries on.
 *   npm run bugfix:fresh -- label [--labeller second]
 *       A person labels the findings, in their own terminal. No AI label exists, and
 *       neither labeller is shown the other's.
 *   npm run bugfix:fresh -- score
 *       Needs the labels committed. Writes results/test/false-alarms.json, with no source code.
 *
 * Labels are added to results/test/fresh-labels.jsonl and never edited. A
 * correction is a line in results/test/fresh-errata.jsonl:
 *   {"key": "...", "label": "false", "reason": "...", "at": "..."}
 */
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { listHash, searchRange } from "../eval/bugfix.js";
import {
  distinctFindings, Erratum, FRESH_WAIT_MS, inFreshWindow, Label, LABELS, pickEligible, scoreFresh, unlabelled, type Distinct,
} from "../eval/bugfix-fresh.js";
import { assertFinished, Paused, runReviews, type Target } from "../eval/bugfix-run.js";
import { readOutcomes } from "../eval/run.js";
import { VERSION_1_RULES } from "../src/rules.js";
import { arg } from "./args.js";
import { requireFreeze, type Freeze } from "./bugfix-git.js";
import { git, selectAt } from "./bugfix-repo.js";
import { review, reviewSettings } from "./bugfix-review.js";
import { searchAll } from "./bugfix-search.js";
import {
  askNote, askOwner, assertCommitted, FRESH_TAG, frozenCases, frozenFresh, localCopy, OUT, readJson, ROOT, searchRequest,
  writeJson, type FreshPr,
} from "./bugfix-store.js";
import { ghJson } from "./github.js";

/** A fixed folder: the test is run once. */
const RUN = join(ROOT, "results", "runs", "bugfix-fresh");
const LABEL_FILE = join(ROOT, "results", "test", "fresh-labels.jsonl");
const ERRATA_FILE = join(ROOT, "results", "test", "fresh-errata.jsonl");
const LIST = join(OUT, "fresh-prs.json");
const rules = [...VERSION_1_RULES];

async function readLines<T>(path: string, parse: (x: unknown) => T): Promise<T[]> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  return text.split("\n").filter(Boolean).map((l) => parse(JSON.parse(l)));
}

const toTargets = (list: FreshPr[]): Target[] =>
  list.map((p) => ({ id: `${p.repo}#${p.number}`, repo: p.repo, pr: p.number, base: p.base, head: p.head }));

async function pick(w: Freeze): Promise<void> {
  if (await readJson(LIST)) throw new Error("fresh-prs.json already exists: the pull requests are chosen once");
  const from = Date.parse(w.frozenAt);
  const ready = new Date(from + FRESH_WAIT_MS);
  if (Date.now() < ready.getTime()) throw new Error(`too early: the pull requests can be chosen from ${ready.toISOString()}`);
  const { cases } = await frozenCases();
  const used = new Set(cases.flatMap((c) => [`${c.repo}#${c.fix}`, `${c.repo}#${c.original_pr}`].map((x) => x.toLowerCase())));
  await assertCommitted(["eval/bugfix/repos.json"]);
  const saved = await readJson<{ lists: Record<string, { repo: string }[]> }>(join(OUT, "repos.json"));
  // A repository can be on both lists. It takes one turn, not two.
  const repos = [...new Map(Object.values(saved!.lists).flat().map((r) => [r.repo.toLowerCase(), r.repo])).values()];

  const DAY = 86_400_000;
  const asDay = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
  const merged: { repo: string; number: number }[] = [];
  for (const repo of repos) {
    const found = await searchRange(Math.floor(from / DAY), Math.floor(ready.getTime() / DAY), (lo, hi) =>
      searchAll(
        (page) => searchRequest("issues", `repo:${repo} is:pr is:merged merged:${asDay(lo)}..${asDay(hi)}`, page),
        (item) => {
          const x = item as { number: number; user: { type: string } | null; pull_request?: { merged_at: string | null } };
          return { number: x.number, bot: x.user?.type === "Bot", mergedAt: x.pull_request?.merged_at ?? "" };
        },
        (x) => String(x.number),
      ),
    );
    for (const p of found)
      if (!p.bot && inFreshWindow(p.mergedAt, w.frozenAt) && !used.has(`${repo}#${p.number}`.toLowerCase())) merged.push({ repo, number: p.number });
    console.log(`${repo}: ${found.length} merged`);
  }

  const list = await pickEligible<{ repo: string; number: number }, FreshPr>(merged, async ({ repo, number }) => {
    const pr = await ghJson<{ merged_at: string; head: { sha: string }; base: { sha: string } }>([`repos/${repo}/pulls/${number}`]);
    const dir = await localCopy(repo, [pr.head.sha, pr.base.sha]);
    if (!dir) return null;
    const base = (await git(dir, ["merge-base", pr.base.sha, pr.head.sha])).trim();
    const { files } = await selectAt(dir, base, pr.head.sha, rules, Number.MAX_SAFE_INTEGER);
    return files.length ? { repo, number, base, head: pr.head.sha, merged_at: pr.merged_at } : null;
  });
  await writeJson(LIST, list);
  const hash = listHash(list);
  console.log(`${list.length} pull requests, hash ${hash}\nCommit eval/bugfix/fresh-prs.json, then: git tag -s ${FRESH_TAG} -m "New pull requests frozen before the run: ${hash}"`);
}

async function show(d: Distinct, list: FreshPr[], position: string): Promise<void> {
  const pr = list.find((p) => `${p.repo}#${p.number}` === d.target)!;
  const f = d.finding;
  const url = `https://github.com/${pr.repo}`;
  console.log(`\n${"=".repeat(90)}\n[${position}] ${d.rule}  ${d.target}${d.alsoIn.length ? ` (also in ${d.alsoIn.join(", ")})` : ""}`);
  console.log(`${url}/pull/${pr.number}/files\n${url}/blob/${pr.head}/${encodeURI(f.file)}#L${f.line_start}-L${f.line_end}\n`);
  const dir = await localCopy(pr.repo, [pr.head]);
  if (dir) {
    const lines = (await git(dir, ["show", `${pr.head}:${f.file}`])).split("\n");
    for (let n = Math.max(1, f.line_start - 12); n <= Math.min(lines.length, f.line_end + 12); n++)
      console.log(`${n >= f.line_start && n <= f.line_end ? ">" : " "}${String(n).padStart(5)}  ${lines[n - 1]}`);
  }
  console.log(`\nThe reviewer says: ${f.explanation}\n`);
  console.log("[t]rue: a realistic defect here that the frozen rule covers");
  console.log("[p]lausible: depends on something you cannot establish from the pull request or the repository at that commit");
  console.log("[f]alse: anything else");
}

async function label(all: Distinct[], list: FreshPr[]): Promise<void> {
  const labeller = arg("labeller", "owner");
  if (labeller !== "owner" && labeller !== "second") throw new Error("--labeller must be owner or second");
  const todo = unlabelled(all, await readLines(LABEL_FILE, (x) => Label.parse(x)), labeller);
  await mkdir(dirname(LABEL_FILE), { recursive: true });
  for (const [i, d] of todo.entries()) {
    await show(d, list, `${i + 1}/${todo.length}`);
    const a = await askOwner("\n[t]rue  [p]lausible  [f]alse  [s]kip  [q]uit > ", ["t", "p", "f", "s", "q"] as const);
    if (a === "q") return;
    if (a === "s") continue;
    const note = await askNote();
    const value = LABELS.find((l) => l.startsWith(a))!;
    await appendFile(LABEL_FILE, JSON.stringify({ key: d.key, labeller, label: value, ...(note ? { note } : {}), at: new Date().toISOString() }) + "\n");
  }
  const left = unlabelled(all, await readLines(LABEL_FILE, (x) => Label.parse(x)), labeller).length;
  console.log(left ? `\n${left} left. Run this again to label them.` : "\nEvery finding is labelled. Commit results/test/fresh-labels.jsonl before anything else.");
}

const command = process.argv[2];
if (!["pick", "run", "label", "score"].includes(command ?? "")) throw new Error("usage: npm run bugfix:fresh -- pick | run | label [--labeller second] | score");
const freeze = await requireFreeze(ROOT);
if (command === "pick") await pick(freeze);
else {
  const { list, hash } = await frozenFresh();
  const targets = toTargets(list);
  if (command === "run") {
    try {
      await runReviews({ dir: RUN, targets, repeats: 1, settings: await reviewSettings(hash), review });
      console.log("Every review is done. Next: label.");
    } catch (e) {
      if (!(e instanceof Paused)) throw e;
      console.error(e.message);
      process.exitCode = 2;
    }
  } else {
    const outcomes = await readOutcomes(RUN);
    assertFinished(targets.map((t) => t.id), outcomes, 1);
    const all = distinctFindings(targets, outcomes);
    if (command === "label") await label(all, list);
    else {
      const labels = await readLines(LABEL_FILE, (x) => Label.parse(x));
      const errata = await readLines(ERRATA_FILE, (x) => Erratum.parse(x));
      if (all.length) await assertCommitted(["results/test/fresh-labels.jsonl"]);
      if (errata.length) await assertCommitted(["results/test/fresh-errata.jsonl"]);
      const result = scoreFresh(targets, outcomes, labels, errata);
      const findings = all.map((d) => ({
        key: d.key, rule: d.rule, pull_request: d.target, also_in: d.alsoIn, file: d.finding.file,
        line_start: d.finding.line_start, line_end: d.finding.line_end,
      }));
      const failed = outcomes.filter((o) => !o.ok).map((o) => ({ review: o.caseId, attempt: o.attempt, failure: o.failure }));
      const meta = await readJson<unknown>(join(RUN, "meta.json"));
      const labellers = labels.some((l) => l.labeller === "second") ? 2 : 1;
      await writeJson(join(ROOT, "results", "test", "false-alarms.json"), { list_hash: hash, labellers, run: meta, result, findings, failed_attempts: failed });
      console.log(JSON.stringify(result, null, 2));
      console.log(`Wrote results/test/false-alarms.json (${labellers} labeller${labellers === 1 ? "" : "s"}). Publish it as it is, good or bad.`);
    }
  }
}
