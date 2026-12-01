/** Finding repositories that are apps, shared by the bug-fix test and the new-project check. */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative } from "node:path";
import { hasAppTarget, isReactNativeApp, searchRange, USED_REPOS, type RepoList } from "../eval/bugfix.js";
import { searchAll } from "./bugfix-search.js";
import { ROOT, searchRequest, writeJson } from "./bugfix-store.js";
import { gh } from "./github.js";

const LANGUAGE: Record<RepoList, string> = { swift: "Swift", typescript: "TypeScript" };
/** Licences GitHub can recognise that are approved by the Open Source Initiative. */
export const OPEN_SOURCE = new Set([
  "0BSD", "AFL-3.0", "AGPL-3.0", "Apache-2.0", "Artistic-2.0", "BSD-2-Clause", "BSD-3-Clause", "BSL-1.0", "ECL-2.0",
  "EPL-1.0", "EPL-2.0", "EUPL-1.1", "EUPL-1.2", "GPL-2.0", "GPL-3.0", "ISC", "LGPL-2.1", "LGPL-3.0", "LPPL-1.3c",
  "MIT", "MIT-0", "MPL-2.0", "MS-PL", "MS-RL", "MulanPSL-2.0", "NCSA", "OFL-1.1", "OSL-3.0", "PostgreSQL", "UPL-1.0",
  "Unlicense", "Zlib",
]);

export interface FoundRepo {
  repo: string;
  stars: number;
  licence: string | null;
  pushed: string;
  branch: string;
}

/** Keeps each answer on disk, so a stopped run resumes and a rerun sees the same data. */
export async function cached<T>(dir: string, key: string, get: () => Promise<T>): Promise<T> {
  const path = join(dir, `${createHash("sha256").update(key).digest("hex")}.json`);
  if (existsSync(path)) return JSON.parse(await readFile(path, "utf8")) as T;
  const value = await get();
  await writeJson(path, value);
  return value;
}

/** Every public repository with this main language and number of stars that is neither archived nor a fork. */
export async function findRepos(list: RepoList, minStars: number, maxStars: number): Promise<FoundRepo[]> {
  const found = await searchRange<FoundRepo>(minStars, maxStars, (lo, hi) =>
    searchAll(
      (page) => searchRequest("repositories", `language:${LANGUAGE[list]} stars:${lo}..${hi} archived:false fork:false is:public`, page),
      (item) => {
        const r = item as { full_name: string; stargazers_count: number; license: { spdx_id: string } | null; pushed_at: string; default_branch: string };
        return { repo: r.full_name, stars: r.stargazers_count, licence: r.license?.spdx_id ?? null, pushed: r.pushed_at, branch: r.default_branch };
      },
      (r) => r.repo,
    ),
  );
  return [...new Map(found.map((r) => [r.repo, r])).values()];
}

/** Whether the repository is an app. "unknown" when GitHub cut the file list short and nothing in it settles the question. */
export async function appCheck(list: RepoList, r: { repo: string; branch: string }): Promise<{ app: boolean | "unknown"; tree: string }> {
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
  return { app: t.truncated ? "unknown" : false, tree: t.sha };
}

/** Parses a private exclusion file and adds the repositories and owner that are always left out. */
export function parseExclusions(text: string): Set<string> {
  const lines = text.split("\n").map((l) => l.trim().toLowerCase());
  return new Set([...lines.filter((l) => l && !l.startsWith("#")), ...USED_REPOS.map((r) => r.toLowerCase()), "saeedbashir"]);
}

export const isExcluded = (excluded: Set<string>, repo: string): boolean =>
  excluded.has(repo.toLowerCase()) || excluded.has(repo.toLowerCase().split("/")[0]!);

/** Reads the exclusion file, which must be outside this repository so its names cannot be published. */
export async function readExclusions(file: string | undefined): Promise<Set<string>> {
  if (!file) throw new Error("--exclude-file is required: a file outside this repository listing owners or owner/name, one per line (it may be empty)");
  const rel = relative(await realpath(ROOT), await realpath(file));
  if (!rel.startsWith("..") && !isAbsolute(rel)) throw new Error("--exclude-file must be outside this repository, so its names cannot be published");
  return parseExclusions(await readFile(file, "utf8"));
}
