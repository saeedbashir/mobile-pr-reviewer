import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

/**
 * Resolves symlinks for the existing part of a path, so ../ and links cannot escape a check.
 * The native realpath also returns the letter case stored on disk, so on macOS (which ignores
 * case) /USERS/x and /Users/x resolve to the same path.
 */
function real(p: string): string {
  let probe = resolve(p);
  const rest: string[] = [];
  while (!existsSync(probe)) {
    rest.unshift(probe.slice(dirname(probe).length + 1));
    const up = dirname(probe);
    if (up === probe) break;
    probe = up;
  }
  return resolve(realpathSync.native(probe), ...rest);
}

/** File systems that ignore letter case by default: the part of a path that does not exist yet is compared that way too. */
const FOLD_CASE = process.platform === "darwin" || process.platform === "win32";

/** True if `child` is `parent` itself or anywhere inside it. */
export function isInside(parent: string, child: string): boolean {
  const fold = (s: string) => (FOLD_CASE ? s.toLowerCase() : s);
  const rel = relative(fold(real(parent)), fold(real(child)));
  return rel === "" || (!rel.startsWith(".." + sep) && rel !== ".." && !isAbsolute(rel));
}

/**
 * Every folder that belongs to the repository at or above `repo`: its working tree
 * (even if `repo` is a subfolder), and, for a linked worktree, the main repository's
 * git folder and working tree. Empty if `repo` is not in a git repository.
 */
export function repositoryRoots(repo: string): string[] {
  const ask = (flag: string) => {
    try {
      return execFileSync("git", ["-C", repo, "rev-parse", "--path-format=absolute", flag], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      return "";
    }
  };
  const roots = [ask("--show-toplevel"), ask("--git-common-dir")].filter(Boolean);
  const common = roots[1];
  // A main repository's git folder is <working tree>/.git: that working tree is protected too.
  if (common && common.endsWith(`${sep}.git`)) roots.push(dirname(common));
  return roots;
}

/**
 * Output for real-code results must be outside this project (it is public)
 * and outside the reviewed repository (it is never written to), wherever in
 * that repository `--repo` points.
 */
export function assertSafeOut(project: string, repo: string, out: string): void {
  if (isInside(project, out)) throw new Error("--out must be outside the mobile-pr-reviewer repository");
  for (const r of [repo, ...repositoryRoots(repo)]) {
    if (isInside(r, out)) throw new Error("--out must be outside the repository being reviewed, which is never written to");
  }
}

const READ_ONLY = new Set(["log", "diff", "show", "rev-parse", "rev-list", "ls-tree"]);
/** Options of read-only subcommands that write files or run programs. */
const WRITES_OR_RUNS = /^(--output|--ext-diff|--textconv|-o$)/;

/** Read-only git against a repository: any other subcommand, or an option that writes or runs something, is refused. */
export function readOnlyGit(repo: string) {
  return (args: string[]): string => {
    if (!READ_ONLY.has(args[0]!)) throw new Error(`refusing a git command that is not read-only: ${args[0]}`);
    const bad = args.find((a) => WRITES_OR_RUNS.test(a));
    if (bad) throw new Error(`refusing a git option that writes or runs something: ${bad}`);
    return execFileSync("git", ["-C", repo, "--no-optional-locks", "--no-pager", ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  };
}
