/**
 * Milestone 0 yield spike, part 1: list merged pull requests from a candidate
 * repository and test whether each one's opening commit can be recovered
 * (plan section 7, tier B). No source code and no model calls.
 *
 * The opening commit is the head when the pull request was opened. GitHub does
 * not record it directly, so two sources are tried, in this order:
 *  1. A force-push after opening: its "before" commit, if that commit was
 *     committed before the pull request was opened.
 *  2. With no force-push: the last commit in the list committed before opening.
 * Both rest on commit dates, which authors can set, so each recovered commit is
 * also checked to still be fetchable. GH Archive was not tried.
 *
 * Usage: npm run spike:fetch -- --repo openedx/openedx-app-ios --count 50 --lang swift
 * Writes eval/realworld/<owner>__<name>/spike-prs.json (pull request numbers and hashes only).
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { languageOf, skipReason } from "../src/rules.js";
import { commitExists, ghJson, graphql } from "./github.js";

const arg = (n: string, d?: string) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : d);
const repo = arg("repo");
if (!repo || !repo.includes("/")) throw new Error("--repo owner/name is required");
const count = Number(arg("count", "50"));
const lang = arg("lang", "swift") as "swift" | "tsx";
// --before YYYY-MM-DD lists pull requests merged before that date (a tuning window), into its own file.
const before = arg("before");
const [owner, name] = repo.split("/") as [string, string];

const QUERY = `query($owner:String!,$name:String!,$n:Int!){repository(owner:$owner,name:$name){pullRequest(number:$n){
  number createdAt mergedAt headRefOid baseRefOid
  files(first:100){totalCount nodes{path}}
  commits(first:100){totalCount nodes{commit{oid committedDate}}}
  timelineItems(first:50,itemTypes:[HEAD_REF_FORCE_PUSHED_EVENT]){nodes{... on HeadRefForcePushedEvent{createdAt beforeCommit{oid committedDate}}}}
}}}`;

interface PR {
  number: number;
  createdAt: string;
  mergedAt: string;
  headRefOid: string;
  baseRefOid: string;
  files: { totalCount: number; nodes: { path: string }[] };
  commits: { totalCount: number; nodes: { commit: { oid: string; committedDate: string } }[] };
  timelineItems: { nodes: { createdAt: string; beforeCommit: { oid: string; committedDate: string } | null }[] };
}

type Method = "force-push-before" | "commit-dates" | "unrecoverable";

function openingCommit(pr: PR): { sha: string | null; method: Method; reason?: string } {
  const opened = Date.parse(pr.createdAt);
  const pushes = pr.timelineItems.nodes.filter((e) => Date.parse(e.createdAt) > opened).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  if (pushes.length) {
    const before = pushes[0]!.beforeCommit;
    if (before && Date.parse(before.committedDate) <= opened) return { sha: before.oid, method: "force-push-before" };
    return { sha: null, method: "unrecoverable", reason: "force-pushed, and the earlier head was committed after opening" };
  }
  if (pr.commits.totalCount > 100) return { sha: null, method: "unrecoverable", reason: "over 100 commits" };
  const before = pr.commits.nodes.filter((n) => Date.parse(n.commit.committedDate) <= opened);
  const last = before.at(-1);
  return last ? { sha: last.commit.oid, method: "commit-dates" } : { sha: null, method: "unrecoverable", reason: "no commit dated before opening" };
}

const search = await ghJson<{ items: { number: number }[] }>([
  `search/issues?q=repo:${repo}+is:pr+is:merged${before ? `+merged:<${before}` : ""}&sort=created&order=desc&per_page=100`,
]);
const prs: Record<string, unknown>[] = [];
for (const { number } of search.items) {
  if (prs.length >= count) break;
  const pr = (await graphql<{ repository: { pullRequest: PR } }>(QUERY, { owner, name, n: number })).repository.pullRequest;
  const source = pr.files.nodes.map((f) => f.path).filter((p) => languageOf(p) === lang && skipReason(p, 0) === null);
  if (source.length === 0) continue;
  const opening = openingCommit(pr);
  const fetchable = opening.sha ? await commitExists(repo, opening.sha) : false;
  prs.push({
    number: pr.number,
    created_at: pr.createdAt,
    merged_at: pr.mergedAt,
    merged_head: pr.headRefOid,
    base_ref: pr.baseRefOid,
    files_total: pr.files.totalCount,
    source_files: source,
    opening_commit: opening.sha,
    opening_method: opening.method,
    opening_reason: opening.reason,
    opening_fetchable: fetchable,
    opening_differs_from_merged_head: opening.sha !== null && opening.sha !== pr.headRefOid,
  });
  console.error(`#${pr.number}: ${source.length} source file(s), opening ${opening.method}${fetchable ? "" : opening.sha ? " (not fetchable)" : ""}`);
}

const tally = (k: string, v: unknown) => prs.filter((p) => p[k] === v).length;
const summary = {
  repo,
  language: lang,
  fetched_at: new Date().toISOString(),
  pull_requests: prs.length,
  span: prs.length ? { newest_created: prs[0]!.created_at, oldest_created: prs.at(-1)!.created_at } : null,
  opening_commit: {
    by_force_push_before: tally("opening_method", "force-push-before"),
    by_commit_dates: tally("opening_method", "commit-dates"),
    unrecoverable: tally("opening_method", "unrecoverable"),
    recovered_and_fetchable: prs.filter((p) => p.opening_commit && p.opening_fetchable).length,
    differs_from_merged_head: tally("opening_differs_from_merged_head", true),
  },
  note: "Commit dates can be set by authors; a recovered opening commit is a best estimate. GH Archive was not checked.",
};
const dir = join(process.cwd(), "eval", "realworld", repo.replace("/", "__"));
await mkdir(dir, { recursive: true });
await writeFile(join(dir, before ? `spike-prs-before-${before}.json` : "spike-prs.json"), JSON.stringify({ summary, prs }, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
