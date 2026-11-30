/**
 * Collects candidates for the bug-fix test (docs/bug-fix-test-protocol.md).
 * No model calls, and the Action is never run. Every command first checks
 * both signed freezes, and refuses if anything frozen has changed.
 *
 *   npm run bugfix -- repos --exclude-file ../private-exclusions.txt
 *       Section 1. Writes eval/bugfix/repos.json. GitHub's answers are kept in
 *       the git-ignored cache, so running it again after the owner's review
 *       uses the same snapshot. The exclude file lives outside this repository
 *       and lists owners or owner/name, one per line; it is never copied here.
 *
 *   npm run bugfix -- search
 *       Section 2. Needs eval/bugfix/repos.json and decisions.json, committed,
 *       with "reviewed_by_owner": true. Writes eval/bugfix/candidates.json.
 *
 * eval/bugfix/decisions.json is the owner's review of the list:
 *   { "reviewed_by_owner": true, "repos": { "owner/name": { "app": false, "reason": "a library" } } }
 * "app": true settles a repository whose file list GitHub cut short.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  hasAppTarget, inHashOrder, isReactNativeApp, listHash, MIN_MERGED_PRS, MIN_STARS, REPOS_PER_LIST,
  searchRange, SEARCHES, USED_REPOS, type RepoList,
} from "../eval/bugfix.js";
import type { RuleId } from "../src/schema.js";
import { arg } from "./args.js";
import { requireFreeze, type Freeze } from "./bugfix-git.js";
import { searchAll, type RawPage } from "./bugfix-search.js";
import { gh } from "./github.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "eval", "bugfix");
const CACHE = join(ROOT, "eval", "realworld", "cache", "bugfix");
const LANGUAGE: Record<RepoList, string> = { swift: "Swift", typescript: "TypeScript" };
/** Licences GitHub can recognise that are approved by the Open Source Initiative. */
const OPEN_SOURCE = new Set([
  "0BSD", "AFL-3.0", "AGPL-3.0", "Apache-2.0", "Artistic-2.0", "BSD-2-Clause", "BSD-3-Clause", "BSL-1.0", "ECL-2.0",
  "EPL-1.0", "EPL-2.0", "EUPL-1.1", "EUPL-1.2", "GPL-2.0", "GPL-3.0", "ISC", "LGPL-2.1", "LGPL-3.0", "LPPL-1.3c",
  "MIT", "MIT-0", "MPL-2.0", "MS-PL", "MS-RL", "MulanPSL-2.0", "NCSA", "OFL-1.1", "OSL-3.0", "PostgreSQL", "UPL-1.0",
  "Unlicense", "Zlib",
]);

interface Repo {
  repo: string;
  stars: number;
  licence: string | null;
  pushed: string;
  branch: string;
}
interface Decisions {
  reviewed_by_owner?: boolean;
  repos?: Record<string, { app: boolean; reason: string }>;
}
interface Listed {
  repo: string;
  stars: number;
  licence: string;
  tree: string;
  merged_prs: number;
}

/** Keeps each answer on disk, so a stopped run resumes and a rerun sees the same data. */
async function cached<T>(key: string, get: () => Promise<T>): Promise<T> {
  const path = join(CACHE, `${createHash("sha256").update(key).digest("hex")}.json`);
  if (existsSync(path)) return JSON.parse(await readFile(path, "utf8")) as T;
  const value = await get();
  await mkdir(CACHE, { recursive: true });
  await writeFile(path, JSON.stringify(value));
  return value;
}

/** GitHub allows 30 searches a minute. */
async function searchRequest(kind: "repositories" | "issues", q: string, page: number, perPage = 100): Promise<RawPage> {
  await new Promise((r) => setTimeout(r, 2100));
  return JSON.parse(await gh(["-X", "GET", `search/${kind}`, "-f", `q=${q}`, "-F", `per_page=${perPage}`, "-F", `page=${page}`])) as RawPage;
}

const day = (s: string) => Date.parse(`${s}T00:00:00Z`) / 86_400_000;
const fromDay = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
const write = (name: string, value: unknown) => writeFile(join(OUT, name), JSON.stringify(value, null, 2) + "\n");

async function decisions(): Promise<Decisions> {
  const path = join(OUT, "decisions.json");
  if (!existsSync(path)) return {};
  const d = JSON.parse(await readFile(path, "utf8")) as Decisions;
  for (const [repo, v] of Object.entries(d.repos ?? {}))
    if (typeof v.app !== "boolean" || !v.reason?.trim()) throw new Error(`decisions.json: ${repo} needs "app" (true or false) and a "reason"`);
  return d;
}

/** Owners and owner/name entries to leave out. The file must be outside this repository. */
async function exclusions(): Promise<Set<string>> {
  const file = arg("exclude-file");
  if (!file) throw new Error("--exclude-file is required: a file outside this repository listing owners or owner/name, one per line (it may be empty)");
  const rel = relative(await realpath(ROOT), await realpath(file));
  if (!rel.startsWith("..")) throw new Error("--exclude-file must be outside this repository, so its names cannot be published");
  const lines = (await readFile(file, "utf8")).split("\n").map((l) => l.trim().toLowerCase());
  return new Set([...lines.filter((l) => l && !l.startsWith("#")), ...USED_REPOS.map((r) => r.toLowerCase()), "saeedbashir"]);
}

async function candidates(list: RepoList): Promise<Repo[]> {
  return cached(`repos:${list}`, async () => {
    const found = await searchRange<Repo>(MIN_STARS, 2_000_000, (lo, hi) =>
      searchAll(
        (page) => searchRequest("repositories", `language:${LANGUAGE[list]} stars:${lo}..${hi} archived:false fork:false is:public`, page),
        (item) => {
          const r = item as { full_name: string; stargazers_count: number; license: { spdx_id: string } | null; pushed_at: string; default_branch: string };
          return { repo: r.full_name, stars: r.stargazers_count, licence: r.license?.spdx_id ?? null, pushed: r.pushed_at, branch: r.default_branch };
        },
        (r) => r.repo,
      ),
    );
    const unique = [...new Map(found.map((r) => [r.repo, r])).values()];
    return unique.sort((a, b) => b.stars - a.stars || (a.repo < b.repo ? -1 : 1));
  });
}

/** Whether the repository is an app. "unknown" when GitHub cut the file list short and nothing in it settles the question. */
async function appCheck(list: RepoList, r: Repo): Promise<{ app: boolean | "unknown"; tree: string }> {
  return cached(`app:${list}:${r.repo}`, async () => {
    const t = JSON.parse(await gh([`repos/${r.repo}/git/trees/${encodeURIComponent(r.branch)}?recursive=1`])) as {
      sha: string;
      truncated: boolean;
      tree: { path: string; type: string; sha: string }[];
    };
    const files = t.tree.filter((f) => f.type === "blob" && !/(^|\/)(node_modules|Pods|Carthage)\//.test(f.path));
    const paths = files.map((f) => f.path);
    const wanted = list === "swift" ? /\.xcodeproj\/project\.pbxproj$/ : /(^|\/)package\.json$/;
    for (const f of files.filter((x) => wanted.test(x.path))) {
      const text = await gh([`repos/${r.repo}/git/blobs/${f.sha}`], "application/vnd.github.raw");
      if (list === "swift" ? hasAppTarget(text) : isReactNativeApp(paths, { path: f.path, text })) return { app: true, tree: t.sha };
    }
    return { app: t.truncated ? ("unknown" as const) : false, tree: t.sha };
  });
}

const mergedCount = (repo: string, w: Freeze) =>
  cached(`merged:${repo}:${w.start}:${w.end}`, async () => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const r = await searchRequest("issues", `repo:${repo} is:pr is:merged merged:${w.start}..${w.end}`, 1, 1);
      if (!r.incomplete_results) return r.total_count;
    }
    throw new Error(`${repo}: the merged pull request count stayed incomplete`);
  });

async function repos(w: Freeze): Promise<void> {
  if (existsSync(join(OUT, "candidates.json"))) throw new Error("candidates.json exists: the repository list cannot change after fixes were searched");
  const excluded = await exclusions();
  const { repos: decided = {} } = await decisions();
  const ruling = new Map(Object.entries(decided).map(([r, v]) => [r.toLowerCase(), v]));
  const lists: Record<string, Listed[]> = {};
  const unknown: string[] = [];
  for (const list of ["swift", "typescript"] as const) {
    const chosen: Listed[] = [];
    for (const r of await candidates(list)) {
      if (chosen.length >= REPOS_PER_LIST) break;
      const name = r.repo.toLowerCase();
      if (excluded.has(name) || excluded.has(name.split("/")[0]!)) continue;
      if (!r.licence || !OPEN_SOURCE.has(r.licence)) continue;
      // Merging a pull request is a push, so a repository with no push in the window has none.
      if (r.pushed.slice(0, 10) < w.start) continue;
      const owner = ruling.get(name);
      if (owner?.app === false) continue;
      const check = await appCheck(list, r);
      if (check.app === false) continue;
      const merged = await mergedCount(r.repo, w);
      if (merged < MIN_MERGED_PRS) continue;
      if (check.app === "unknown" && !owner) {
        unknown.push(r.repo);
        continue;
      }
      chosen.push({ repo: r.repo, stars: r.stars, licence: r.licence, tree: check.tree, merged_prs: merged });
    }
    lists[list] = chosen;
    console.log(`${list}: ${chosen.length} repositories`);
  }
  if (unknown.length) throw new Error(`GitHub cut these file lists short. Decide each one in eval/bugfix/decisions.json, then run this again: ${unknown.join(", ")}`);
  await mkdir(OUT, { recursive: true });
  await write("repos.json", { window: w, lists });
  console.log(`Wrote eval/bugfix/repos.json, hash ${listHash({ window: w, lists })}. The owner now reviews it (decisions.json) and runs this again if anything is removed.`);
}

async function assertCommitted(paths: string[]): Promise<void> {
  const git = async (args: string[]) => (await promisify(execFile)("git", args, { cwd: ROOT })).stdout.trim();
  for (const p of paths) {
    const tracked = await git(["ls-files", "--", p]);
    const dirty = await git(["status", "--porcelain", "--", p]);
    if (!tracked || dirty) throw new Error(`${p} must be committed, with no changes, before any fixes are searched`);
  }
}

async function search(w: Freeze): Promise<void> {
  if (existsSync(join(OUT, "candidates.json"))) throw new Error("candidates.json already exists; fixes are searched once");
  await assertCommitted(["eval/bugfix/repos.json", "eval/bugfix/decisions.json"]);
  const d = await decisions();
  if (d.reviewed_by_owner !== true) throw new Error('decisions.json needs "reviewed_by_owner": true before any fixes are searched');
  const saved = JSON.parse(await readFile(join(OUT, "repos.json"), "utf8")) as { window: Freeze; lists: Record<RepoList, Listed[]> };
  if (saved.window.start !== w.start || saved.window.end !== w.end) throw new Error("repos.json was built for a different fix window");
  const removed = new Set(Object.entries(d.repos ?? {}).filter(([, v]) => !v.app).map(([r]) => r.toLowerCase()));
  const stale = Object.values(saved.lists).flat().filter((r) => removed.has(r.repo.toLowerCase()));
  if (stale.length) throw new Error(`run "repos" again: the owner removed ${stale.map((r) => r.repo).join(", ")}`);

  const rules: Record<string, unknown[]> = {};
  for (const [rule, { lists, phrases }] of Object.entries(SEARCHES) as [RuleId, NonNullable<(typeof SEARCHES)[RuleId]>][]) {
    const found = new Map<string, { repo: string; number: number; phrases: string[]; bot: boolean }>();
    const names = [...new Set(lists.flatMap((l) => saved.lists[l].map((r) => r.repo)))].sort();
    for (const repo of names) {
      for (const phrase of phrases) {
        const hits = await cached(`fixes:${repo}:${phrase}:${w.start}:${w.end}`, () =>
          searchRange(day(w.start), day(w.end), (lo, hi) =>
            searchAll(
              (page) => searchRequest("issues", `"${phrase}" in:title,body repo:${repo} is:pr is:merged merged:${fromDay(lo)}..${fromDay(hi)}`, page),
              (item) => {
                const x = item as { number: number; user: { type: string } | null };
                // No titles or author names are kept, only whether the author is a bot.
                return { number: x.number, bot: x.user?.type === "Bot" };
              },
              (x) => String(x.number),
            ),
          ),
        );
        for (const h of hits) {
          const key = `${repo}#${h.number}`;
          const entry = found.get(key) ?? { repo, number: h.number, phrases: [], bot: h.bot };
          if (!entry.phrases.includes(phrase)) entry.phrases.push(phrase);
          found.set(key, entry);
        }
      }
    }
    rules[rule] = inHashOrder([...found.values()], (x) => `${x.repo}#${x.number}`);
    console.log(`${rule}: ${found.size} candidates`);
  }
  await write("candidates.json", { window: w, rules });
  console.log(`Wrote eval/bugfix/candidates.json, hash ${listHash({ window: w, rules })}. Screen each rule in this order.`);
}

const command = process.argv[2];
if (command !== "repos" && command !== "search") throw new Error("usage: npm run bugfix -- repos --exclude-file <path> | search");
const freeze = await requireFreeze(ROOT);
console.log(`Both freezes verified. Fix window: ${freeze.start} to ${freeze.end}.`);
await (command === "repos" ? repos(freeze) : search(freeze));
