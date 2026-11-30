/** Git checks for the bug-fix test: the freeze guard, and the first step of tracing a bug (protocol section 4). */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { assertSha } from "./args.js";

const exec = promisify(execFile);
const git = async (cwd: string, args: string[]) => (await exec("git", args, { cwd, maxBuffer: 64 * 1024 * 1024 })).stdout;

export const PROTOCOL_TAG = "v2-protocol-frozen";
export const RULES_TAG = "v2-rules-frozen";
const PROTOCOL = "docs/bug-fix-test-protocol.md";
/** Everything that decides the cases or the result. */
const FROZEN_PATHS = [
  "rules", "src", "dist", ":(glob)eval/*.ts", ":(glob)scripts/bugfix*.ts", "scripts/github.ts", "scripts/args.ts",
  "eval/bugfix/cutoff.json", "action.yml", "package.json", "package-lock.json",
];

export interface Freeze {
  /** First and last day of the fix window, YYYY-MM-DD in UTC. */
  start: string;
  end: string;
  /** When v2-rules-frozen was signed, to the second. */
  frozenAt: string;
}

/**
 * Refuses to go on unless both freezes are signed, the protocol came first,
 * and nothing that was frozen has changed since, committed or not.
 */
export async function requireFreeze(root: string): Promise<Freeze> {
  for (const tag of [PROTOCOL_TAG, RULES_TAG]) {
    try {
      await git(root, ["tag", "-v", tag]);
    } catch {
      throw new Error(`${tag} is missing or its signature does not verify: no repositories or fixes may be searched yet (protocol, "Order")`);
    }
  }
  try {
    await git(root, ["merge-base", "--is-ancestor", `refs/tags/${PROTOCOL_TAG}^{commit}`, `refs/tags/${RULES_TAG}^{commit}`]);
  } catch {
    throw new Error(`${RULES_TAG} does not come after ${PROTOCOL_TAG}`);
  }
  await unchanged(root, PROTOCOL_TAG, [PROTOCOL]);
  await unchanged(root, RULES_TAG, FROZEN_PATHS);

  let cutoff: { start?: unknown; source?: unknown };
  try {
    cutoff = JSON.parse(await git(root, ["show", `refs/tags/${RULES_TAG}:eval/bugfix/cutoff.json`]));
  } catch {
    throw new Error(`eval/bugfix/cutoff.json must be part of ${RULES_TAG}, with "start" (YYYY-MM-DD) and "source"`);
  }
  const { start, source } = cutoff;
  if (typeof start !== "string" || !isDay(start) || typeof source !== "string" || !source.startsWith("https://"))
    throw new Error('eval/bugfix/cutoff.json needs "start" (YYYY-MM-DD) and an https "source"');
  const tagged = (await git(root, ["for-each-ref", "--format=%(taggerdate:unix)", `refs/tags/${RULES_TAG}`])).trim();
  const frozenAt = new Date(Number(tagged) * 1000).toISOString();
  const end = frozenAt.slice(0, 10);
  if (start > end) throw new Error(`the fix window is empty: ${start} is after ${end}`);
  return { start, end, frozenAt };
}

export function isDay(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(s);
}

async function unchanged(root: string, tag: string, paths: string[]): Promise<void> {
  // git diff does not see untracked files, so a new rule or source file is checked for separately.
  const changed = (await git(root, ["diff", "--name-only", `refs/tags/${tag}`, "--", ...paths])).trim();
  const added = (await git(root, ["ls-files", "--others", "--exclude-standard", "--", ...paths])).trim();
  const all = [changed, added].filter(Boolean).join("\n").split("\n").filter(Boolean);
  if (all.length) throw new Error(`changed since ${tag}: ${all.join(", ")}`);
}

/**
 * Section 4, step 1: the commits that last touched these lines, ignoring
 * whitespace and following moved and copied lines. This is only a starting
 * point: the person tracing must still show that the bug is absent before
 * the original pull request and present after it.
 */
export async function blame(repoDir: string, fixParent: string, path: string, lines: number[]): Promise<{ line: number; commit: string }[]> {
  assertSha(fixParent);
  const out: { line: number; commit: string }[] = [];
  for (const line of lines) {
    if (!Number.isInteger(line) || line < 1) throw new Error(`not a line number: ${line}`);
    const text = await git(repoDir, ["blame", "-w", "-M", "-C", "--porcelain", "-L", `${line},${line}`, fixParent, "--", path]);
    out.push({ line, commit: text.slice(0, 40) });
  }
  return out;
}
