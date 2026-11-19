import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertSafeOut, isInside, readOnlyGit } from "../scripts/safe-paths.js";
import { arg, assertRev, assertSha, intArg, positiveArg } from "../scripts/args.js";

let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "mpr-paths-"));
  await mkdir(join(root, "project"));
  await mkdir(join(root, "reviewed"));
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe("output paths for real-code results", () => {
  it("refuses the project, the reviewed repository, and anything inside either", () => {
    const p = join(root, "project");
    const r = join(root, "reviewed");
    expect(() => assertSafeOut(p, r, join(p, "results"))).toThrow(/mobile-pr-reviewer/);
    expect(() => assertSafeOut(p, r, join(r, "x"))).toThrow(/never written to/);
    expect(() => assertSafeOut(p, r, join(r, "x", "..", "y"))).toThrow(/never written to/);
    expect(() => assertSafeOut(p, r, join(root, "private"))).not.toThrow();
  });

  it("does not mistake a sibling whose name starts with two dots for a parent", () => {
    expect(isInside(join(root, "project"), join(root, "project", "..private"))).toBe(true);
    expect(isInside(join(root, "project"), join(root, "..private"))).toBe(false);
  });

  it("follows a symlink that points into the reviewed repository", async () => {
    const link = join(root, "innocent-looking");
    await symlink(join(root, "reviewed"), link);
    expect(() => assertSafeOut(join(root, "project"), join(root, "reviewed"), join(link, "out"))).toThrow(/never written to/);
  });

  it("allows only read-only git subcommands, and none of their options that write or run something", () => {
    const git = readOnlyGit(root);
    for (const bad of ["checkout", "commit", "stash", "fetch", "reset", "push"]) expect(() => git([bad])).toThrow(/not read-only/);
    for (const bad of [["log", "--output=x"], ["diff", "--output", "x"], ["show", "--ext-diff"], ["diff", "--textconv"]])
      expect(() => git(bad)).toThrow(/writes or runs/);
  });

  it.runIf(process.platform === "darwin")("is not fooled by a path typed in a different letter case (macOS ignores case)", () => {
    const p = join(root, "project");
    expect(isInside(p, join(p.toUpperCase(), "results", "x"))).toBe(true);
    expect(() => assertSafeOut(p, join(root, "reviewed"), join(p.toUpperCase(), "results"))).toThrow(/mobile-pr-reviewer/);
  });

  it("protects the whole reviewed repository when --repo is a subfolder or a linked worktree", async () => {
    const main = join(root, "main-repo");
    await mkdir(join(main, "sub"), { recursive: true });
    const g = (args: string[]) => execFileSync("git", ["-C", main, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    g(["init", "-q", "-b", "main"]);
    g(["config", "user.email", "t@example.com"]);
    g(["config", "user.name", "t"]);
    await writeFile(join(main, "sub", "a.txt"), "a\n");
    g(["add", "."]);
    g(["commit", "-qm", "a"]);
    g(["worktree", "add", "-q", join(root, "linked"), "-b", "w"]);
    const p = join(root, "project");
    expect(() => assertSafeOut(p, join(main, "sub"), join(main, "out"))).toThrow(/never written to/);
    expect(() => assertSafeOut(p, join(root, "linked"), join(main, "out"))).toThrow(/never written to/);
    expect(() => assertSafeOut(p, join(root, "linked"), join(main, ".git", "x"))).toThrow(/never written to/);
    expect(() => assertSafeOut(p, join(main, "sub"), join(root, "private-results"))).not.toThrow();
  });
});

describe("script options", () => {
  it("refuses a missing or mistyped value instead of turning it into NaN", () => {
    expect(intArg("count", 30, 1, ["node", "s"])).toBe(30);
    expect(intArg("count", 30, 1, ["node", "s", "--count", "5"])).toBe(5);
    expect(() => intArg("count", 30, 1, ["node", "s", "--count"])).toThrow(/needs a value/);
    expect(() => intArg("count", 30, 1, ["node", "s", "--count", "--all"])).toThrow(/needs a value/);
    expect(() => intArg("count", 30, 1, ["node", "s", "--count", "3O"])).toThrow(/whole number/);
    expect(() => intArg("concurrency", 3, 1, ["node", "s", "--concurrency", "0"])).toThrow(/at least 1/);
    expect(positiveArg("budget", 5, ["node", "s", "--budget", "2.5"])).toBe(2.5);
    expect(() => positiveArg("budget", 5, ["node", "s", "--budget", "0"])).toThrow(/positive/);
    expect(arg("repo", undefined, ["node", "s"])).toBeUndefined();
  });

  it("accepts only commit hashes and revision names where git expects them, never an option", () => {
    expect(assertSha("1e52b74")).toBe("1e52b74");
    expect(() => assertSha("--output=/tmp/x")).toThrow(/not a commit hash/);
    expect(assertRev("HEAD~2")).toBe("HEAD~2");
    expect(assertRev("origin/main")).toBe("origin/main");
    expect(() => assertRev("--output=x")).toThrow(/not a revision/);
  });
});
