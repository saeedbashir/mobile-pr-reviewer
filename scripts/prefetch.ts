/**
 * Downloads the files a pull request check will read in one request, instead
 * of one connection per file. It only fills the local copy: selectAt still
 * decides which files count.
 */
import { execFile } from "node:child_process";
import { languageOf, rulesFor } from "../src/rules.js";
import type { RuleId } from "../src/schema.js";
import { assertSha } from "./args.js";
import { git } from "./bugfix-repo.js";

const NO_FILE = /^0+$/;
const SUBMODULE = "160000";

/** Tries again after each wait. If every try fails, the last error is thrown, so a failed download is never taken as an answer. */
export async function withRetries<T>(
  work: () => Promise<T>,
  waits = [5_000, 20_000, 60_000],
  sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await work();
    } catch (e) {
      const wait = waits[i];
      if (wait === undefined) throw e;
      console.log(`  a download failed; trying again in ${wait / 1000} s (retry ${i + 1} of ${waits.length})`);
      await sleep(wait);
    }
  }
}

/** Runs git with this text as its input. */
function gitWithInput(dir: string, args: string[], input: string, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile("git", args, { cwd: dir, env, maxBuffer: 256 * 1024 * 1024 }, (e, stdout) => (e ? reject(e) : resolve(stdout)));
    // If git stops early, its own error is the one to report, not the closed pipe.
    child.stdin!.on("error", () => {});
    child.stdin!.end(input);
  });
}

/** The ones that are not in the local copy. Checking does not download anything. */
export async function missingBlobs(dir: string, ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const out = await gitWithInput(dir, ["cat-file", "--batch-check"], ids.join("\n") + "\n", { ...process.env, GIT_NO_LAZY_FETCH: "1" });
  return out.split("\n").filter((l) => l.endsWith(" missing")).map((l) => l.split(" ")[0]!);
}

/** The contents selectAt may read between base and head: both sides of each changed file that a rule covers. */
export async function blobsToRead(dir: string, base: string, head: string, rules: RuleId[]): Promise<string[]> {
  const out = await git(dir, ["diff", "--raw", "--no-abbrev", "-z", "-M", assertSha(base), assertSha(head)]);
  const fields = out.split("\0");
  const ids = new Set<string>();
  for (let i = 0; i < fields.length && fields[i]; ) {
    // ":<old mode> <new mode> <old id> <new id> <status>", then the path, or the old and new paths.
    const [oldMode, newMode, oldId, newId, status] = fields[i++]!.slice(1).split(" ") as [string, string, string, string, string];
    if (/^[RC]/.test(status)) i++;
    const path = fields[i++]!;
    if (status.startsWith("D") || !languageOf(path) || !rulesFor(path).some((r) => rules.includes(r))) continue;
    for (const [mode, id] of [[oldMode, oldId], [newMode, newId]] as const) if (mode !== SUBMODULE && !NO_FILE.test(id)) ids.add(id);
  }
  return [...ids];
}

/** Puts everything selectAt will read into the local copy, or throws. */
export async function prefetch(dir: string, base: string, head: string, rules: RuleId[]): Promise<void> {
  await fetchBlobs(dir, await blobsToRead(dir, base, head, rules));
}

/** Downloads these contents in one request, if any are missing, or throws. */
export async function fetchBlobs(dir: string, ids: string[]): Promise<void> {
  const missing = await missingBlobs(dir, ids);
  if (!missing.length) return;
  // The same request git makes for one missing file, with every id in it.
  await gitWithInput(
    dir,
    ["-c", "fetch.negotiationAlgorithm=noop", "fetch", "-q", "origin", "--no-tags", "--no-write-fetch-head", "--recurse-submodules=no", "--filter=blob:none", "--stdin"],
    missing.join("\n") + "\n",
  );
  const left = await missingBlobs(dir, missing);
  if (left.length) throw new Error(`${left.length} of ${missing.length} files are still missing after the download`);
}
