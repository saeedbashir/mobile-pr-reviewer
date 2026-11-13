import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

/** Resolves symlinks for the existing part of a path, so ../ and links cannot escape a check. */
function real(p: string): string {
  let probe = resolve(p);
  const rest: string[] = [];
  while (!existsSync(probe)) {
    rest.unshift(probe.slice(dirname(probe).length + 1));
    const up = dirname(probe);
    if (up === probe) break;
    probe = up;
  }
  return resolve(realpathSync(probe), ...rest);
}

/** True if `child` is `parent` itself or anywhere inside it. */
export function isInside(parent: string, child: string): boolean {
  const rel = relative(real(parent), real(child));
  return rel === "" || (!rel.startsWith(".." + sep) && rel !== ".." && !isAbsolute(rel));
}

/**
 * Output for real-code results must be outside this project (it is public)
 * and outside the reviewed repository (it is never written to).
 */
export function assertSafeOut(project: string, repo: string, out: string): void {
  if (isInside(project, out)) throw new Error("--out must be outside the mobile-pr-reviewer repository");
  if (isInside(repo, out)) throw new Error("--out must be outside the repository being reviewed, which is never written to");
}

const READ_ONLY = new Set(["log", "diff", "show", "rev-parse", "rev-list", "ls-tree"]);

/** Read-only git against a repository: any other subcommand is refused. */
export function readOnlyGit(repo: string) {
  return (args: string[]): string => {
    if (!READ_ONLY.has(args[0]!)) throw new Error(`refusing a git command that is not read-only: ${args[0]}`);
    return execFileSync("git", ["-C", repo, "--no-optional-locks", ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  };
}
