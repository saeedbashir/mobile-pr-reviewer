import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { batchBlocker, CANDIDATE_RULES_HASH, judgedOf, OwnerLabel, type Progress } from "../eval/newcheck.js";
import { VERSION_1_RULES } from "../src/rules.js";
import { rulesHash } from "../scripts/newcheck-plan.js";

// Made-up findings and labels only.
const ROOT = join(import.meta.dirname, "..");
const key = (n: number) => n.toString(16).padStart(64, "0");
const at = "2026-12-02T00:00:00Z";
const t = (n: number, batch = 1, group = 1) => OwnerLabel.parse({ key: key(n), label: "true", group, batch, at });
const p = (n: number) => OwnerLabel.parse({ key: key(n), label: "plausible", group: 1, batch: 1, at });
const f = (n: number, cause: string, more: object = {}) =>
  OwnerLabel.parse({ key: key(n), label: "false", cause, real_bug: false, group: 1, batch: 1, at, ...more });
const progress = (over: Partial<Progress>): Progress => ({ finished: {}, findings: [], labels: [], ...over });

describe("the owner's labels", () => {
  it("needs a cause and an answer about a real bug for a false finding, and neither for the others", () => {
    expect(() => OwnerLabel.parse({ key: key(1), label: "false", real_bug: false, group: 1, batch: 1, at })).toThrow(/cause/);
    expect(() => OwnerLabel.parse({ key: key(1), label: "false", cause: "x", group: 1, batch: 1, at })).toThrow(/real_bug/);
    expect(() => OwnerLabel.parse({ key: key(1), label: "false", cause: "  ", real_bug: true, group: 1, batch: 1, at })).toThrow();
    expect(() => OwnerLabel.parse({ key: key(1), label: "true", cause: "x", group: 1, batch: 1, at })).toThrow(/only a false/);
    expect(() => OwnerLabel.parse({ key: key(1), label: "true", group: 1, batch: 6, at })).toThrow();
    expect(() => OwnerLabel.parse({ key: key(1), label: "true", group: 1, batch: 1, at, ai: "true" })).toThrow();
  });

  it("counts two false findings as one cause only when the owner links them, or writes the same words", () => {
    const linked = judgedOf([f(1, "app-lifetime object"), f(2, "a singleton", { same_cause_as: key(1) })]);
    expect(linked.get(key(2))).toEqual({ label: "false", cause: "app-lifetime object" });
    expect(judgedOf([f(1, "a"), f(2, "b")]).get(key(2))!.cause).toBe("b");
    expect(() => judgedOf([f(2, "b", { same_cause_as: key(1) }), f(1, "a")])).toThrow(/earlier false/);
    expect(() => judgedOf([t(1), f(2, "b", { same_cause_as: key(1) })])).toThrow(/earlier false/);
    expect(() => judgedOf([t(1), p(1)])).toThrow(/twice/);
  });
});

describe("when a batch may start", () => {
  it("runs the batches of a group in order, each once", () => {
    expect(batchBlocker(1, 1, progress({}))).toBeNull();
    expect(batchBlocker(1, 2, progress({}))).toMatch(/batch 1 must finish/);
    expect(batchBlocker(1, 1, progress({ finished: { 1: [1] } }))).toMatch(/already finished/);
    expect(batchBlocker(1, 3, progress({ finished: { 1: [1, 2] } }))).toBeNull();
    expect(batchBlocker(1, 6, progress({}))).toMatch(/not a batch/);
    expect(batchBlocker(3, 1, progress({}))).toMatch(/not a group/);
  });

  it("waits until every finding so far has the owner's label", () => {
    const findings = [key(1), key(2)];
    expect(batchBlocker(1, 2, progress({ finished: { 1: [1] }, findings, labels: [t(1)] }))).toMatch(/1 finding\(s\) still need/);
    expect(batchBlocker(1, 2, progress({ finished: { 1: [1] }, findings, labels: [t(1), p(2)] }))).toBeNull();
  });

  it("stops for good after a clear problem", () => {
    const labels = [f(1, "app-lifetime object"), f(2, "same", { same_cause_as: key(1) })];
    const blocked = batchBlocker(1, 2, progress({ finished: { 1: [1] }, findings: [key(1), key(2)], labels }));
    expect(blocked).toMatch(/clear problem/);
    expect(batchBlocker(1, 2, progress({ finished: { 1: [1] }, findings: [key(1), key(2), key(3)], labels: [f(1, "a"), f(2, "b"), f(3, "c")] }))).toMatch(/3 more/);
  });

  it("starts group 2 only after group 1, and only with fewer than 5 findings", () => {
    const all = { 1: [1, 2, 3, 4, 5] };
    expect(batchBlocker(2, 1, progress({ finished: { 1: [1, 2, 3, 4] } }))).toMatch(/group 1 must finish/);
    expect(batchBlocker(2, 1, progress({ finished: all, findings: [key(1)], labels: [t(1)] }))).toBeNull();
    const five = [1, 2, 3, 4, 5];
    expect(batchBlocker(2, 1, progress({ finished: all, findings: five.map(key), labels: five.map((n) => t(n)) }))).toMatch(/not needed/);
    expect(batchBlocker(2, 2, progress({ finished: { ...all, 2: [1] }, findings: five.map(key), labels: five.map((n) => t(n)) }))).toBeNull();
  });
});

describe("the reviewed rules", () => {
  it("are the candidate's, with the published hash", async () => {
    const dir = await mkdtemp(join(tmpdir(), "mpr-rules-"));
    try {
      for (const rule of VERSION_1_RULES) {
        const name = `${rule.toLowerCase()}.md`;
        await writeFile(join(dir, name), await readFile(join(ROOT, rule === "SW-RETAIN-CYCLE" ? "eval/candidate-rules" : "rules", name)));
      }
      expect(await rulesHash(dir)).toBe(CANDIDATE_RULES_HASH);
      expect(await readFile(join(ROOT, "docs/new-project-check.md"), "utf8")).toContain(CANDIDATE_RULES_HASH);
      await writeFile(join(dir, "rn-async-race.md"), "changed");
      expect(await rulesHash(dir)).not.toBe(CANDIDATE_RULES_HASH);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("does nothing without a command", () => {
    const run = () => execFileSync("npx", ["tsx", "scripts/newcheck-review.ts"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    expect(run).toThrow(/usage/);
  }, 30_000);
});
