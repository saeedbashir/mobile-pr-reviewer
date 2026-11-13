import { mkdtemp, mkdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertSafeOut, isInside, readOnlyGit } from "../scripts/safe-paths.js";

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

  it("allows only read-only git subcommands", () => {
    const git = readOnlyGit(root);
    for (const bad of ["checkout", "commit", "stash", "fetch", "reset", "push"]) expect(() => git([bad])).toThrow(/not read-only/);
  });
});
