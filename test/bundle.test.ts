import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");

describe("the bundled Action", () => {
  it("matches a fresh build of the source, and runs from a foreign folder with its parser working", async () => {
    const out = await mkdtemp(join(tmpdir(), "mpr-bundle-"));
    try {
      execFileSync(process.execPath, [join(ROOT, "scripts", "build-action.mjs"), "--out", out], { cwd: ROOT });
      const fresh = await readFile(join(out, "action.mjs"), "utf8");
      const committed = await readFile(join(ROOT, "dist", "action.mjs"), "utf8");
      expect(committed === fresh, "dist/action.mjs is stale: run npm run build:action").toBe(true);
      const env = { PATH: process.env.PATH, MPR_SELFTEST: "1" };
      expect(execFileSync(process.execPath, [join(ROOT, "dist", "action.mjs")], { cwd: tmpdir(), env, encoding: "utf8" })).toMatch(
        /selftest function_declaration arrow_function/,
      );
      expect(execFileSync(process.execPath, [join(ROOT, "dist", "action.mjs")], { cwd: tmpdir(), env: { PATH: process.env.PATH }, encoding: "utf8" })).toMatch(
        /pull_request events only/,
      );
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  }, 60_000);

  it("pins only the Claude Code CLI as a run-time dependency, with an integrity hash", async () => {
    const pkg = JSON.parse(await readFile(join(ROOT, "dist", "package.json"), "utf8"));
    expect(Object.keys(pkg.dependencies)).toEqual(["@anthropic-ai/claude-code"]);
    const lock = await readFile(join(ROOT, "dist", "package-lock.json"), "utf8");
    expect(lock).toMatch(/"node_modules\/@anthropic-ai\/claude-code"[\s\S]*?"integrity": "sha512-/);
  });
});
