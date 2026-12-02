/**
 * The React Native app folders at one commit, for the new-project check
 * (plan, second change of 2 December 2026). Only package.json files are
 * downloaded, and nothing is checked out or run.
 */
import { isReactNativeApp } from "../eval/bugfix.js";
import { assertSha } from "./args.js";
import { git } from "./bugfix-repo.js";
import { fetchBlobs } from "./prefetch.js";

const SKIPPED = /(^|\/)(node_modules|Pods|Carthage)\//;

/** Each folder whose package.json passes the section 2 app test, ending in "/", or "" for the repository's root. */
export async function appFolders(dir: string, sha: string): Promise<string[]> {
  const listing = await git(dir, ["ls-tree", "-r", "-z", "--full-tree", assertSha(sha)]);
  const files: { id: string; path: string }[] = [];
  for (const entry of listing.split("\0").filter(Boolean)) {
    // "<mode> <type> <id>\t<path>"
    const tab = entry.indexOf("\t");
    const [, type, id] = entry.slice(0, tab).split(" ") as [string, string, string];
    const path = entry.slice(tab + 1);
    if (type === "blob" && !SKIPPED.test(path)) files.push({ id, path });
  }
  const paths = files.map((f) => f.path);
  const packages = files.filter((f) => /(^|\/)package\.json$/.test(f.path));
  await fetchBlobs(dir, [...new Set(packages.map((p) => p.id))]);
  const folders: string[] = [];
  for (const p of packages) {
    const text = await git(dir, ["cat-file", "blob", p.id]);
    if (isReactNativeApp(paths, { path: p.path, text })) folders.push(p.path.slice(0, -"package.json".length));
  }
  return folders.sort();
}
