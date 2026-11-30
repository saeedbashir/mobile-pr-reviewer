/** Reads pull requests from a local git copy the way the Action does, and checks a traced case (protocol section 4). */
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { keepFinding, parseNameStatusZ } from "../src/diff.js";
import { rulesFor, skipReason } from "../src/rules.js";
import type { RuleId } from "../src/schema.js";
import { selectFiles, type Selection } from "../src/select.js";
import type { FullCase } from "../eval/bugfix-records.js";
import { assertSha } from "./args.js";

const exec = promisify(execFile);
const BIG = 256 * 1024 * 1024;

export const git = async (dir: string, args: string[]): Promise<string> => (await exec("git", args, { cwd: dir, maxBuffer: BIG })).stdout;

export async function isAncestor(dir: string, a: string, b: string): Promise<boolean> {
  try {
    await git(dir, ["merge-base", "--is-ancestor", assertSha(a), assertSha(b)]);
    return true;
  } catch (e) {
    // 1 means "no". Anything else, such as a missing commit, is an error.
    if ((e as { code?: unknown }).code === 1) return false;
    throw e;
  }
}

/** The files one review of base..head would read, chosen by the Action's own code. */
export async function selectAt(dir: string, base: string, head: string, rules: RuleId[], maxFiles: number): Promise<Selection> {
  assertSha(base);
  assertSha(head);
  const changed = parseNameStatusZ(await git(dir, ["diff", "--name-status", "-z", "-M", base, head]));
  // Only an absent path is null. Any other failure, such as a lost connection
  // while fetching, stops the run: it must not look like a deleted file.
  const reader = (sha: string) => {
    return (path: string): string | null => {
      const listed = execFileSync("git", ["ls-tree", "-z", sha, "--", `:(literal)${path}`], { cwd: dir, encoding: "utf8" });
      const blob = listed.match(/^\d+ blob ([0-9a-f]{40})\t/)?.[1];
      return blob ? execFileSync("git", ["cat-file", "blob", blob], { cwd: dir, encoding: "utf8", maxBuffer: BIG }) : null;
    };
  };
  return selectFiles(changed, { rules, maxFiles, head: reader(head), base: reader(base) });
}

/** The parts of section 4 that code can check. Whether the bug is absent, then present, is for a person. */
export async function caseProblems(dir: string, c: FullCase, rules: RuleId[]): Promise<string[]> {
  const mergeBase = (await git(dir, ["merge-base", assertSha(c.base), assertSha(c.head)])).trim();
  if (mergeBase !== c.base) return [`base is not the merge base (${mergeBase})`];
  if (skipReason(c.file, 0)) return [`${c.file} is a kind of file the Action never reviews: ${skipReason(c.file, 0)}`];
  if (!rulesFor(c.file).includes(c.rule)) return [`${c.rule} does not apply to ${c.file}`];
  // No file cap here: a file left out by the limits is a miss, not a bad case.
  const { files, skipped } = await selectAt(dir, c.base, c.head, rules, Number.MAX_SAFE_INTEGER);
  const file = files.find((f) => f.path === c.file);
  if (!file) return skipped.some((s) => s.path === c.file) ? [] : [`${c.file} is not changed by the original pull request`];
  if (c.line_end > file.parsed.lineCount) return [`line ${c.line_end} is past the end of ${c.file}`];
  if (!keepFinding(file.parsed, file.change, c.anchor_line)) return [`${c.file}:${c.anchor_line} is in code the original pull request did not change`];
  return [];
}
