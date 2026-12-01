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
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  inHashOrder, listHash, MIN_MERGED_PRS, MIN_STARS, REPOS_PER_LIST, searchRange, SEARCHES, type RepoList,
} from "../eval/bugfix.js";
import type { RuleId } from "../src/schema.js";
import { arg } from "./args.js";
import { requireFreeze, type Freeze } from "./bugfix-git.js";
import { appCheck, cached as cachedIn, findRepos, isExcluded, OPEN_SOURCE, readExclusions } from "./bugfix-repos.js";
import { searchAll } from "./bugfix-search.js";
import { assertCommitted, searchRequest } from "./bugfix-store.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "eval", "bugfix");
const CACHE = join(ROOT, "eval", "realworld", "cache", "bugfix");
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

const cached = <T>(key: string, get: () => Promise<T>): Promise<T> => cachedIn(CACHE, key, get);
/** The most stars first, then by name. */
const candidates = (list: RepoList) =>
  cached(`repos:${list}`, async () => (await findRepos(list, MIN_STARS, 2_000_000)).sort((a, b) => b.stars - a.stars || (a.repo < b.repo ? -1 : 1)));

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
  const excluded = await readExclusions(arg("exclude-file"));
  const { repos: decided = {} } = await decisions();
  const ruling = new Map(Object.entries(decided).map(([r, v]) => [r.toLowerCase(), v]));
  const lists: Record<string, Listed[]> = {};
  const unknown: string[] = [];
  for (const list of ["swift", "typescript"] as const) {
    const chosen: Listed[] = [];
    for (const r of await candidates(list)) {
      if (chosen.length >= REPOS_PER_LIST) break;
      const name = r.repo.toLowerCase();
      if (isExcluded(excluded, r.repo)) continue;
      if (!r.licence || !OPEN_SOURCE.has(r.licence)) continue;
      // Merging a pull request is a push, so a repository with no push in the window has none.
      if (r.pushed.slice(0, 10) < w.start) continue;
      const owner = ruling.get(name);
      if (owner?.app === false) continue;
      const check = await cached(`app:${list}:${r.repo}`, () => appCheck(list, r));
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
