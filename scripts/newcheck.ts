/**
 * Chooses the projects and pull requests for the new-project check
 * (docs/new-project-check.md, sections 2 and 3). No model calls.
 *
 *   npm run newcheck -- projects --group 1 --exclude-file ../private-exclusions.txt
 *       Writes eval/newcheck/list-group1.json: group 1's projects, with 20 pull
 *       requests for each. --group 2 continues in the same order, needs group
 *       1's list, and stops if group 1 would come out differently (plan,
 *       "Change on 2 December 2026"). GitHub's answers stay in the git-ignored cache, so
 *       running it again after the owner's review uses the same ones. Names
 *       from the exclude file are never written or printed. Nothing is
 *       checked out, and no test code is run.
 *
 * eval/newcheck/decisions.json is the owner's review of the list:
 *   { "repos": { "owner/name": { "app": false, "reason": "a template" } } }
 * "app": true settles a repository whose file list GitHub cut short.
 */
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { listHash, searchRange, type RepoList } from "../eval/bugfix.js";
import {
  GROUPS, inAppFolder, inPullOrder, inWindow, makeGroups, PER_GROUP, pickProjects, PLAN_CHANGE_COMMIT, PLAN_COMMIT, PRS_PER_PROJECT, STARS, WINDOW,
  type Project, type Pull,
} from "../eval/newcheck.js";
import { VERSION_1_RULES } from "../src/rules.js";
import { arg, intArg } from "./args.js";
import { git, selectAt } from "./bugfix-repo.js";
import { appCheck, cached as cachedIn, findRepos, isExcluded, OPEN_SOURCE, readExclusions, type FoundRepo } from "./bugfix-repos.js";
import { searchAll } from "./bugfix-search.js";
import { assertCommitted, localCopy, readJson, ROOT, searchRequest, writeJson } from "./bugfix-store.js";
import { ghJson } from "./github.js";
import { appFolders } from "./app-folders.js";
import { prefetch, withRetries } from "./prefetch.js";

const OUT = join(ROOT, "eval", "newcheck");
const CACHE = join(ROOT, "eval", "realworld", "cache", "newcheck");
const cached = <T>(key: string, get: () => Promise<T>): Promise<T> => cachedIn(CACHE, key, get);
const exec = promisify(execFile);

/** Everything that decides which projects and pull requests are chosen. */
const CODE = [
  "eval/newcheck.ts", "eval/bugfix.ts", "scripts/newcheck.ts", "scripts/bugfix-repos.ts", "scripts/bugfix-repo.ts",
  "scripts/bugfix-search.ts", "scripts/bugfix-store.ts", "scripts/bugfix-git.ts", "scripts/github.ts", "scripts/args.ts", "scripts/prefetch.ts", "scripts/app-folders.ts",
  "src/select.ts", "src/rules.ts", "src/diff.ts", "src/parse.ts", "test/newcheck.test.ts", "test/prefetch.test.ts", "test/app-folders.test.ts", "package.json", "package-lock.json",
];

/** Refuses to search unless the published plan, candidate rule and shipped rules are unchanged, and the code is committed. */
async function requirePlan(): Promise<void> {
  const same = async (ref: string, paths: string[]) => {
    const changed = (await git(ROOT, ["diff", "--name-only", ref, "--", ...paths])).trim();
    const added = (await git(ROOT, ["ls-files", "--others", "--exclude-standard", "--", ...paths])).trim();
    if (changed || added) throw new Error(`changed since ${ref.slice(0, 12)}: ${[changed, added].filter(Boolean).join(", ")}`);
  };
  for (const c of [PLAN_COMMIT, PLAN_CHANGE_COMMIT])
    await exec("git", ["merge-base", "--is-ancestor", c, "HEAD"], { cwd: ROOT }).catch(() => {
      throw new Error(`the plan's commit ${c.slice(0, 12)} is not part of this branch`);
    });
  await same(PLAN_COMMIT, ["eval/candidate-rules"]);
  await same(PLAN_CHANGE_COMMIT, ["docs/new-project-check.md"]);
  await same("v0.1.3", ["rules"]);
  await assertCommitted(CODE);
}

interface Decisions {
  repos?: Record<string, { app: boolean; reason: string }>;
}

async function decisions(): Promise<Map<string, { app: boolean; reason: string }>> {
  const d = (await readJson<Decisions>(join(OUT, "decisions.json"))) ?? {};
  for (const [repo, v] of Object.entries(d.repos ?? {}))
    if (typeof v.app !== "boolean" || !v.reason?.trim()) throw new Error(`decisions.json: ${repo} needs "app" (true or false) and a "reason"`);
  return new Map(Object.entries(d.repos ?? {}).map(([r, v]) => [r.toLowerCase(), v]));
}

/** Pull requests merged in the window that were not written by a bot. */
async function mergedPulls(repo: string): Promise<{ number: number }[]> {
  const day = (s: string) => Date.parse(`${s}T00:00:00Z`) / 86_400_000;
  const text = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
  return cached(`pulls:${repo}`, async () => {
    const found = await searchRange(day(WINDOW.start), day(WINDOW.end), (lo, hi) =>
      searchAll(
        (page) => searchRequest("issues", `repo:${repo} is:pr is:merged merged:${text(lo)}..${text(hi)}`, page),
        (item) => {
          const x = item as { number: number; user: { type: string } | null; pull_request?: { merged_at: string | null } };
          // No titles or author names are kept.
          return { number: x.number, bot: x.user?.type === "Bot", merged: x.pull_request?.merged_at ?? "" };
        },
        (x) => String(x.number),
      ),
    );
    return found.filter((x) => !x.bot && inWindow(x.merged)).map(({ number }) => ({ number }));
  });
}

/**
 * The pull request's commits, or null when the Action would review no file in
 * it. For React Native, one of those files must be inside an app folder at the
 * pull request's final commit (plan, second change of 2 December 2026).
 */
async function eligible(list: RepoList, repo: string, number: number): Promise<Pull | null> {
  return cached(`${list === "swift" ? "eligible" : "eligible-in-app"}:${repo}#${number}`, async () => {
    const pr = await ghJson<{ merged_at: string; head: { sha: string }; base: { sha: string } }>([`repos/${repo}/pulls/${number}`]);
    const dir = await withRetries(() => localCopy(repo, [pr.head.sha, pr.base.sha]));
    if (!dir) return null;
    const base = (await git(dir, ["merge-base", pr.base.sha, pr.head.sha])).trim();
    await withRetries(() => prefetch(dir, base, pr.head.sha, [...VERSION_1_RULES]));
    const { files } = await selectAt(dir, base, pr.head.sha, [...VERSION_1_RULES], Number.MAX_SAFE_INTEGER);
    if (list === "typescript" && files.length) {
      const folders = await withRetries(() => appFolders(dir, pr.head.sha));
      if (!files.some((f) => inAppFolder(f.path, folders))) return null;
    }
    return files.length ? { number, base, head: pr.head.sha, merged_at: pr.merged_at } : null;
  });
}

const listFile = (group: number) => join(OUT, `list-group${group}.json`);
interface GroupList {
  plan: string;
  change: string;
  window: typeof WINDOW;
  group: number;
  projects: (Project & { stars: number; licence: string })[];
}

async function projects(group: number): Promise<void> {
  if (group > GROUPS) throw new Error(`there are only ${GROUPS} groups`);
  if (await readJson(join(OUT, `started-group${group}.json`))) throw new Error(`group ${group}'s reviews have started, so its list can no longer change`);
  const earlier: GroupList[] = [];
  for (let g = 1; g < group; g++) {
    const l = await readJson<GroupList>(listFile(g));
    if (!l) throw new Error(`group ${g}'s list must be published first`);
    earlier.push(l);
  }
  const excluded = await readExclusions(arg("exclude-file"));
  const ruling = await decisions();
  const owners = new Set<string>();
  const details: Record<string, { stars: number; licence: string }> = {};
  const chosen: Record<RepoList, Project[]> = { swift: [], typescript: [] };

  for (const list of ["swift", "typescript"] as const) {
    const all = await cached<FoundRepo[]>(`repos:${list}`, () => findRepos(list, STARS.min, STARS.max));
    const open = all.filter(
      // Merging a pull request is a push, so a repository with no push in the window has none.
      (r) => !isExcluded(excluded, r.repo) && r.licence !== null && OPEN_SOURCE.has(r.licence) && r.pushed.slice(0, 10) >= WINDOW.start,
    );
    console.log(`${list}: ${open.length} repositories to check, in hash order`);
    chosen[list] = await pickProjects(open, group * PER_GROUP[list], owners, async (r) => {
      const said = ruling.get(r.repo.toLowerCase());
      if (said?.app === false) return null;
      const { app } = await cached(`app:${list}:${r.repo}`, () => appCheck(list, r));
      if (app === false) return null;
      const merged = await mergedPulls(r.repo);
      if (merged.length < PRS_PER_PROJECT) return null;
      const pulls: Pull[] = [];
      for (const { number } of inPullOrder(r.repo, merged)) {
        if (pulls.length === PRS_PER_PROJECT) break;
        const p = await eligible(list, r.repo, number);
        if (p) pulls.push(p);
      }
      if (pulls.length < PRS_PER_PROJECT) return null;
      if (app === "unknown" && !said) {
        // Going on would choose a different project from the one the order gives.
        throw new Error(`GitHub cut the file list of ${r.repo} short. Decide whether it is an app in eval/newcheck/decisions.json, then run this again`);
      }
      details[r.repo] = { stars: r.stars, licence: r.licence! };
      console.log(`  ${r.repo} qualifies`);
      return { repo: r.repo, pulls };
    });
  }

  const groups = makeGroups(chosen.swift, chosen.typescript, group);
  if (!groups) {
    throw new Error(
      `not enough projects for group ${group} (${chosen.swift.length} Swift, ${chosen.typescript.length} React Native): ` +
        (group === 1 ? "the check does not start" : "group 2 does not run, and the result uses group 1 alone"),
    );
  }
  for (const [i, l] of earlier.entries()) {
    const again = groups[i]!.map((p) => ({ repo: p.repo, pulls: p.pulls }));
    const was = l.projects.map((p) => ({ repo: p.repo, pulls: p.pulls }));
    if (JSON.stringify(again) !== JSON.stringify(was)) throw new Error(`group ${i + 1} came out differently from its published list, so this stops`);
  }
  const list: GroupList = {
    plan: PLAN_COMMIT,
    change: PLAN_CHANGE_COMMIT,
    window: WINDOW,
    group,
    projects: groups[group - 1]!.map((p) => ({ ...p, ...details[p.repo]! })),
  };
  await writeJson(listFile(group), list);
  console.log(`Wrote eval/newcheck/list-group${group}.json, hash ${listHash(list)}. The owner now checks that each project is a real app.`);
}

if (process.argv[2] !== "projects") throw new Error("usage: npm run newcheck -- projects --group <1 or 2> --exclude-file <path>");
const group = intArg("group", 0);
await requirePlan();
await projects(group);
