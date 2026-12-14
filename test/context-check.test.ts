import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runConfig } from "../eval/configs.js";
import type { Runner } from "../src/claude.js";
import type { CodeSource } from "../src/context.js";
import { fileChange } from "../src/diff.js";
import { ParsedFile } from "../src/parse.js";

const BASE = "final class Model {\n  var bag = Set<AnyCancellable>()\n  func bind() {\n  }\n}\n";
const HEAD = "final class Model {\n  var bag = Set<AnyCancellable>()\n  func bind() {\n    source.sink { value in\n      self.value = value\n    }\n    .store(in: &bag)\n  }\n}\n";
const OTHER = "@main\nstruct App {\n  @State private var model = Model()\n}\n";

const init = JSON.stringify({ type: "system", subtype: "init", apiKeySource: "none" }) + "\n";
const ok = (structured: object) => ({ exitCode: 0, stdout: init + JSON.stringify({ type: "result", subtype: "success", is_error: false, structured_output: structured }), stderr: "", timedOut: false });
const finding = {
  rule_id: "SW-RETAIN-CYCLE", rule_detail: null, severity: "high", file: "Model.swift", line_start: 4, line_end: 6,
  detected_pattern: "p", evidence: "source.sink { value in", explanation: "EXPLANATION-SENTINEL", suggested_fix: "s",
};

const source: CodeSource = {
  async grep(word) {
    return OTHER.split("\n").flatMap((text, i) => (new RegExp(`\\b${word}\\b`).test(text) ? [{ path: "App.swift", line: i + 1, text }] : []));
  },
  async read(path) {
    return path === "App.swift" ? OTHER : null;
  },
};

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), "mpr-ctx-"));
  await writeFile(join(dir, "sw-retain-cycle.md"), "# SW-RETAIN-CYCLE\n\n## Report when\nx\n");
  const file = { path: "Model.swift", base: BASE, head: HEAD, change: fileChange(BASE, HEAD), language: "swift" as const, parsed: await ParsedFile.parse(HEAD, "swift") };
  const c = { id: "ctx", set: "dev", meta: { kind: "clean", rule: null, expected: [], lookalikes: [] }, files: [file] } as never;
  return { dir, c };
}

describe("B1X: the context check", () => {
  it("shows the check excerpts from other files, never the reviewer's explanation, and drops what the excerpts rule out", async () => {
    const { dir, c } = await setup();
    const prompts: string[] = [];
    const systems: string[] = [];
    const runner: Runner = async (args, stdin) => {
      prompts.push(stdin);
      const { readFile } = await import("node:fs/promises");
      systems.push(await readFile(args[args.indexOf("--system-prompt-file") + 1]!, "utf8"));
      if (stdin.includes("Finding to check:")) {
        const seesOwner = /<context-[0-9a-f]+ path="App.swift"/.test(stdin);
        return ok({ confirmed: !seesOwner, evidence: "", reason: seesOwner ? "App.swift holds the model for the app's lifetime" : "r" });
      }
      return ok({ findings: [finding] });
    };
    try {
      const { outcome } = await runConfig("B1X", c, 1, 1, {
        mode: "subscription", model: "m", effort: "low", maxBudgetUsdPerCall: 1, timeoutMs: 1000, rulesDir: dir, rules: ["SW-RETAIN-CYCLE"], runner, context: source,
      });
      expect(outcome.ok).toBe(true);
      expect(outcome.findings).toEqual([]);
      expect(outcome.rejectedByVerifier?.[0]?.reason).toMatch(/App.swift/);
      expect(outcome.contextChecks).toEqual([
        { finding, confirmed: false, reason: "App.swift holds the model for the app's lifetime", excerpts: [{ path: "App.swift", from: 1, to: 4, why: "a place that uses Model, the type or component the finding is in" }] },
      ]);
      const check = prompts.find((p) => p.includes("Finding to check:"))!;
      expect(check).toContain("3: \t@State private var model = Model()".replace("\t", "  "));
      expect(check).not.toContain("EXPLANATION-SENTINEL");
      expect(systems.at(-1)).toMatch(/excerpts from other files/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("refuses to run without the reviewed commit", async () => {
    const { dir, c } = await setup();
    const runner: Runner = async (_a, stdin) => (stdin.includes("Finding to check:") ? ok({ confirmed: true, evidence: "", reason: "r" }) : ok({ findings: [finding] }));
    try {
      await expect(
        runConfig("B1X", c, 1, 1, { mode: "subscription", model: "m", effort: "low", maxBudgetUsdPerCall: 1, timeoutMs: 1000, rulesDir: dir, rules: ["SW-RETAIN-CYCLE"], runner }),
      ).rejects.toThrow(/needs the reviewed commit/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
