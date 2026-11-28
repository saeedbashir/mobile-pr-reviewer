import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Runner } from "../src/claude.js";
import { stripExamples } from "../src/prompt.js";
import { CANARY, CANARY_TAG, loadCase, loadCases } from "../eval/cases.js";
import type { Outcome } from "../eval/configs.js";
import { readOutcomes, runHarness } from "../eval/run.js";
import { compare, matches, recommend, scoreCaseRun, scoreRun, type CaseValues } from "../eval/score.js";
import { pairedBootstrap, wilson } from "../eval/stats.js";

// Harness fixtures only: minimal code shapes that exercise the scorer's paths.
// They are not evaluation cases and carry no claim about any rule.
const TAIL = `// ${CANARY_TAG}\n`;
const BASE = `final class Model {
  var bag = Set<AnyCancellable>()
  func bind() {
  }
}
${TAIL}`;
const POSITIVE = `final class Model {
  var bag = Set<AnyCancellable>()
  func bind() {
    source.sink { value in
      self.value = value
    }
    .store(in: &bag)
  }
}
${TAIL}`;
const LOOKALIKE = POSITIVE.replace("{ value in", "{ [weak self] value in").replace("self.value", "self?.value");
const CLEAN = BASE.replace("  func bind() {\n  }", "  func bind() {\n    log()\n  }");

const meta = (over: object) => ({ canary: CANARY, author: "owner", composite: false, lookalikes: [], expected: [], ...over });
const EXPECTED = { rule: "SW-RETAIN-CYCLE", file: "Model.swift", anchor_line: 4, line_start: 4, line_end: 6 };

async function writeCase(root: string, rel: string, head: string, m: object, base: string | null = BASE, name = "Model.swift") {
  const dir = join(root, rel);
  await mkdir(join(dir, "head"), { recursive: true });
  await writeFile(join(dir, "head", name), head);
  if (base !== null) {
    await mkdir(join(dir, "base"), { recursive: true });
    await writeFile(join(dir, "base", name), base);
  }
  await writeFile(join(dir, "expected.json"), JSON.stringify(m));
}

const finding = (over: object = {}) => ({
  rule_id: "SW-RETAIN-CYCLE",
  rule_detail: null,
  severity: "high",
  file: "Model.swift",
  line_start: 4,
  line_end: 6,
  detected_pattern: "stored-closure-strong-self",
  evidence: "source.sink { value in",
  explanation: "e",
  suggested_fix: "s",
  ...over,
});

const outcome = (caseId: string, over: Partial<Outcome> = {}): Outcome => ({
  config: "B0",
  caseId,
  repeat: 1,
  attempt: 1,
  ok: true,
  findings: [],
  preExisting: [],
  droppedGrounding: [],
  other: [],
  outOfScope: [],
  calls: [],
  costUsd: 0,
  durationMs: 0,
  ...over,
});

const result = (findings: object[]) =>
  JSON.stringify({ type: "system", subtype: "init", apiKeySource: "none" }) +
  "\n" +
  JSON.stringify({
    type: "result",
    subtype: "success",
    is_error: false,
    duration_ms: 1000,
    num_turns: 2,
    total_cost_usd: 0.01,
    session_id: "s",
    modelUsage: { m: { inputTokens: 1000, outputTokens: 5, costUSD: 0.01, costBasis: "list" } },
    structured_output: { findings },
  });

describe("statistics", () => {
  it("computes a Wilson interval", () => {
    const w = wilson(15, 20);
    expect(w.low).toBeCloseTo(0.5313, 3);
    expect(w.high).toBeCloseTo(0.8881, 3);
    expect(wilson(0, 0)).toEqual({ low: 0, high: 1 });
  });

  it("bootstraps reproducibly and reports dropped draws", () => {
    const xs = [1, 0, 1, 1, 0, 1, 0, 1];
    const stat = (idx: number[]) => idx.reduce((a, i) => a + xs[i]!, 0) / idx.length;
    const a = pairedBootstrap(xs.length, stat, 2000, 7);
    expect(pairedBootstrap(xs.length, stat, 2000, 7)).toEqual(a);
    expect(a.point).toBeCloseTo(0.625);
    expect(a.low).toBeLessThan(a.point);
    expect(a.droppedDraws).toBe(0);
    expect(pairedBootstrap(3, () => NaN, 10, 1).droppedDraws).toBe(10);
  });
});

describe("case loading", () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "mpr-cases-"));
  });
  afterAll(() => rm(root, { recursive: true, force: true }));
  const load = (rel: string, set: "dev" | "test" = "dev") => loadCase(join(root, rel), rel, set);

  it("refuses inconsistent metadata, model-written test cases and a wrong rule", async () => {
    await writeCase(root, "bad/dev/no-expected", POSITIVE, meta({ kind: "positive", rule: "SW-RETAIN-CYCLE" }));
    await expect(load("bad/dev/no-expected")).rejects.toThrow(/no expected finding/);
    await writeCase(root, "bad/test/ai", POSITIVE, meta({ kind: "positive", rule: "SW-RETAIN-CYCLE", author: "ai-assisted", expected: [EXPECTED] }));
    await expect(load("bad/test/ai", "test")).rejects.toThrow(/written by a person/);
    await writeCase(root, "bad/dev/canary", POSITIVE, { ...meta({ kind: "clean", rule: null }), canary: "nope" });
    await expect(load("bad/dev/canary")).rejects.toThrow();
    await writeCase(
      root,
      "bad/dev/wrong-rule",
      POSITIVE,
      meta({ kind: "positive", rule: "RN-ASYNC-RACE", expected: [{ ...EXPECTED, rule: "RN-ASYNC-RACE", line_end: 4 }] }),
    );
    await expect(load("bad/dev/wrong-rule")).rejects.toThrow(/does not apply/);
  });

  it("requires the canary in every source file", async () => {
    await writeCase(root, "bad/dev/no-tag", POSITIVE.replace(TAIL, ""), meta({ kind: "positive", rule: "SW-RETAIN-CYCLE", expected: [EXPECTED] }));
    await expect(load("bad/dev/no-tag")).rejects.toThrow(/canary comment/);
  });

  it("refuses an expected finding in code the diff does not touch", async () => {
    // Base and head differ only outside the closure and its function: the class line.
    await writeCase(
      root,
      "bad/dev/untouched2",
      POSITIVE.replace("final class Model {", "final class Model { // edited"),
      meta({ kind: "positive", rule: "SW-RETAIN-CYCLE", expected: [EXPECTED] }),
      POSITIVE,
    );
    await expect(load("bad/dev/untouched2")).rejects.toThrow(/does not touch/);
  });

  it("checks that a composite case has five to eight changed files", async () => {
    await writeCase(root, "bad/dev/composite", POSITIVE, meta({ kind: "positive", rule: "SW-RETAIN-CYCLE", composite: true, expected: [EXPECTED] }));
    await expect(load("bad/dev/composite")).rejects.toThrow(/five to eight/);
  });

  it("includes a clean diff only when an in-scope rule applies to it", async () => {
    const cases = join(root, "scoped");
    await writeCase(cases, "clean/dev/swift", CLEAN, meta({ kind: "clean", rule: null }));
    await writeCase(cases, "clean/dev/rn", `const a = 2;\n${TAIL}`, meta({ kind: "clean", rule: null }), `const a = 1;\n${TAIL}`, "a.tsx");
    expect((await loadCases(cases, "dev", ["SW-RETAIN-CYCLE"])).map((c) => c.id)).toEqual(["clean/dev/swift"]);
    expect((await loadCases(cases, "dev", ["RN-ASYNC-RACE"])).map((c) => c.id)).toEqual(["clean/dev/rn"]);
  });
});

describe("matching and rescoring", () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "mpr-match-"));
  });
  afterAll(() => rm(root, { recursive: true, force: true }));

  it("matches by construct, tolerates a range that starts one line early, and caps wide ranges", async () => {
    await writeCase(root, "m/dev/pos", POSITIVE, meta({ kind: "positive", rule: "SW-RETAIN-CYCLE", expected: [EXPECTED] }));
    const c = await loadCase(join(root, "m/dev/pos"), "m/dev/pos", "dev");
    const e = c.meta.expected[0]!;
    const m = (o: object) => matches(c, finding(o) as never, e);
    expect(m({ line_start: 5, line_end: 5 })).toBe(true);
    expect(m({ line_start: 3, line_end: 5 })).toBe(true);
    expect(m({ line_start: 7, line_end: 7 })).toBe(false);
    expect(m({ line_start: 3, line_end: 30 })).toBe(false);
    expect(m({ rule_id: "IAP-TXN-LIFECYCLE" })).toBe(false);
  });

  it("counts duplicates once and re-applies the change filter when rescoring", async () => {
    const c = await loadCase(join(root, "m/dev/pos"), "m/dev/pos", "dev");
    // Recorded as pre-existing by older code; the current filter keeps it.
    const o = outcome(c.id, { findings: [finding()] as never, preExisting: [finding({ line_start: 5, line_end: 5, evidence: "self.value = value" })] as never });
    const cr = scoreCaseRun(c, 1, [o], ["SW-RETAIN-CYCLE"]);
    expect(cr.hits).toEqual([0]);
    expect(cr.falsePositives).toHaveLength(0);
    // A finding that no longer passes grounding is not counted.
    const bad = scoreCaseRun(c, 1, [outcome(c.id, { findings: [finding({ evidence: "self" })] as never })], ["SW-RETAIN-CYCLE"]);
    expect(bad.hits).toEqual([]);
    expect(bad.falsePositives).toEqual([]);
  });

  it("falls back to the anchor line when a construct holds two candidates", async () => {
    const two = POSITIVE.replace("      self.value = value\n", "      self.value = value\n      self.other = value\n");
    await writeCase(
      root,
      "m/dev/two",
      two,
      meta({
        kind: "positive",
        rule: "SW-RETAIN-CYCLE",
        expected: [{ rule: "SW-RETAIN-CYCLE", file: "Model.swift", anchor_line: 5, line_start: 5, line_end: 5 }],
        lookalikes: [{ rule: "SW-RETAIN-CYCLE", file: "Model.swift", anchor_line: 6 }],
      }),
    );
    const c = await loadCase(join(root, "m/dev/two"), "m/dev/two", "dev");
    const e = c.meta.expected[0]!;
    expect(matches(c, finding({ line_start: 6, line_end: 6 }) as never, e)).toBe(false);
    expect(matches(c, finding({ line_start: 5, line_end: 5 }) as never, e)).toBe(true);
    expect(matches(c, finding({ line_start: 5, line_end: 6 }) as never, e)).toBe(false);
  });
});

describe("harness end to end with a fake model", () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "mpr-harness-"));
    const cases = join(root, "cases");
    await writeCase(cases, "sw-retain-cycle/dev/pos-1", POSITIVE, meta({ kind: "positive", rule: "SW-RETAIN-CYCLE", expected: [EXPECTED] }));
    await writeCase(
      cases,
      "sw-retain-cycle/dev/look-1",
      LOOKALIKE,
      meta({ kind: "lookalike", rule: "SW-RETAIN-CYCLE", lookalikes: [{ rule: "SW-RETAIN-CYCLE", file: "Model.swift", anchor_line: 4 }] }),
    );
    await writeCase(cases, "clean/dev/clean-1", CLEAN, meta({ kind: "clean", rule: null }));
  });
  afterAll(() => rm(root, { recursive: true, force: true }));

  // On the positive case the fake first quotes evidence that is not in the
  // file, so the grounding retry runs; the retry repeats a passed finding,
  // which must not be counted twice. The clean case fails once.
  let cleanFailures = 0;
  const fake: Runner = async (_args, stdin) => {
    const out = (s: string) => ({ exitCode: 0, stdout: s, stderr: "", timedOut: false });
    if (stdin.includes("[weak self]")) return out(result([finding({ evidence: "source.sink { [weak self] value in" })]));
    if (stdin.includes("source.sink")) {
      if (stdin.includes("failed automatic checks")) return out(result([finding(), finding({ line_start: 5, line_end: 5, evidence: "self.value = value" })]));
      return out(result([finding({ line_start: 5, line_end: 5, evidence: "self.value = value" }), finding({ evidence: "self.value = nil, 0" })]));
    }
    if (cleanFailures++ === 0) return { exitCode: 1, stdout: "", stderr: "rate limited", timedOut: false };
    return out(result([]));
  };

  const options = () => ({
    config: "B0" as const,
    set: "dev" as const,
    rules: ["SW-RETAIN-CYCLE" as const],
    repeats: 2,
    concurrency: 2,
    runId: "t1",
    casesDir: join(root, "cases"),
    rulesDir: join(root, "rules"),
    resultsDir: join(root, "results"),
    mode: "subscription" as const,
    model: "m",
    effort: "low",
    maxBudgetUsdPerCall: 0.1,
    timeoutMs: 5000,
    maxAttempts: 3,
    maxRunTokens: 1e9,
    frozenRun: false,
    runner: fake,
    cliVersion: "test",
    log: () => {},
  });

  it("runs, stores raw outputs, retries grounding once without duplicates, and resumes failed work", async () => {
    const first = await runHarness(options());
    expect(first.outcomes.filter((o) => !o.ok)).toHaveLength(1);
    const pos = first.outcomes.find((o) => o.caseId.includes("pos-1") && o.repeat === 1)!;
    expect(pos.calls).toHaveLength(2);
    expect(pos.findings).toHaveLength(2);
    const raw = await readdir(join(first.runDir, "raw", "sw-retain-cycle_dev_pos-1"));
    expect(raw.sort()).toEqual(["r1-a1-call1.json", "r1-a1-call2.json", "r2-a1-call1.json", "r2-a1-call2.json"]);

    const second = await runHarness(options());
    expect(second.outcomes).toHaveLength(first.outcomes.length + 1);
    expect(second.outcomes.filter((o) => o.ok)).toHaveLength(6);

    const cases = await loadCases(join(root, "cases"), "dev", ["SW-RETAIN-CYCLE"]);
    const score = scoreRun("B0", cases, await readOutcomes(second.runDir), 2, ["SW-RETAIN-CYCLE"]);
    const m = score.perRule[0]!;
    expect(m.recall?.value).toBe(1);
    expect(m.lookalikeFalsePositiveRate?.value).toBe(1);
    expect(m.falsePositivesPerCleanDiff).toBe(0);
    expect(score.failedRuns).toBe(0);
    expect(score.flipRate).toBe(0);
    expect(score.cost.unpricedModels).toEqual(["m"]);
    expect(score.thresholdFlags.join(" ")).toMatch(/look-alike false-positive rate 100.0% is over 10%/);
  });

  it("stops on a credential mismatch, and a resume after the fix runs the stopped case again", async () => {
    // Stateless, unlike \`fake\`, so this test does not use up its one planned failure.
    const stable: Runner = async (args, stdin, o) =>
      stdin.includes("source.sink") ? fake(args, stdin, o) : { exitCode: 0, stdout: result([]), stderr: "", timedOut: false };
    const wrongKey: Runner = async (args, stdin, o) => {
      const r = await stable(args, stdin, o);
      return { ...r, stdout: r.stdout.replace('"apiKeySource":"none"', '"apiKeySource":"ANTHROPIC_API_KEY"') };
    };
    const opts = { ...options(), runId: "auth", concurrency: 1, repeats: 1, runner: wrongKey };
    await expect(runHarness(opts)).rejects.toThrow(/credential that does not match/);
    const stopped = await readOutcomes(join(root, "results", "runs", "auth"));
    expect(stopped.map((x) => x.failure)).toEqual(["auth-mismatch"]);
    const resumed = await runHarness({ ...opts, runner: stable });
    const byCase = new Map(resumed.outcomes.filter((x) => x.ok).map((x) => [x.caseId, x]));
    expect(byCase.size).toBe(3);
  });

  it("refuses a resume with different settings, the test set without --frozen-run, and unbuilt configurations", async () => {
    await expect(runHarness({ ...options(), model: "other" })).rejects.toThrow(/different model/);
    await expect(runHarness({ ...options(), maxBudgetUsdPerCall: 9 })).rejects.toThrow(/different max_budget_usd_per_call/);
    await expect(runHarness({ ...options(), set: "test", runId: "t2" })).rejects.toThrow(/run once/);
    await expect(
      runHarness({ ...options(), config: "C2" as never, runId: "t3", rules: ["SW-RETAIN-CYCLE", "IAP-UNVERIFIED-UNLOCK"] as never }),
    ).rejects.toThrow(/integration pass/);
  });

  it("runs the per-file pass and the verifier (C3), keeping only confirmed findings with real evidence", async () => {
    const rulesDir = join(root, "rules");
    await mkdir(rulesDir, { recursive: true });
    await writeFile(join(rulesDir, "sw-retain-cycle.md"), "# SW-RETAIN-CYCLE\n\n## Report when\nx\n\n## Examples\ny\n\n## Provenance\nsecret\n");
    const prompts: string[] = [];
    const verifying: Runner = async (_args, stdin) => {
      prompts.push(stdin);
      const out = (s: string) => ({ exitCode: 0, stdout: s, stderr: "", timedOut: false });
      const init = JSON.stringify({ type: "system", subtype: "init", apiKeySource: "none" }) + "\n";
      if (stdin.includes("Finding to check:")) {
        // Confirm the positive with real evidence; "confirm" the look-alike with invented evidence.
        const confirmed = { confirmed: true, evidence: stdin.includes("[weak self]") ? "nothing like this" : "source.sink { value in", reason: "r" };
        return out(init + JSON.stringify({ type: "result", subtype: "success", is_error: false, structured_output: confirmed }));
      }
      if (stdin.includes("[weak self]")) return out(result([finding({ evidence: "source.sink { [weak self] value in", explanation: "EXPLANATION-SENTINEL" })]));
      if (stdin.includes("source.sink")) return out(result([finding({ explanation: "EXPLANATION-SENTINEL" })]));
      return out(result([]));
    };
    const r = await runHarness({ ...options(), config: "C3", runId: "c3", runner: verifying, repeats: 1, concurrency: 1, rulesDir });
    const pos = r.outcomes.find((o) => o.caseId.includes("pos-1"))!;
    const look = r.outcomes.find((o) => o.caseId.includes("look-1"))!;
    expect(pos.findings).toHaveLength(1);
    expect(look.findings).toHaveLength(0);
    expect(look.rejectedByVerifier?.[0]?.reason).toMatch(/evidence is not in the file/);
    // The verifier never sees the reviewer's explanation, and the model never sees provenance.
    const verifierPrompts = prompts.filter((p) => p.includes("Finding to check:"));
    expect(verifierPrompts.length).toBe(2);
    expect(verifierPrompts.every((p) => !p.includes("EXPLANATION-SENTINEL"))).toBe(true);
    expect(prompts.every((p) => !p.includes("secret"))).toBe(true);
    const cases = await loadCases(join(root, "cases"), "dev", ["SW-RETAIN-CYCLE"]);
    const s = scoreRun("C3", cases, r.outcomes, 1, ["SW-RETAIN-CYCLE"]);
    expect(s.perRule[0]!.recall?.value).toBe(1);
    expect(s.perRule[0]!.lookalikeFalsePositiveRate?.value).toBe(0);
  });

  it("keeps the meta needed to reproduce a score", async () => {
    const m = JSON.parse(await readFile(join(root, "results", "runs", "t1", "meta.json"), "utf8"));
    for (const k of ["model", "effort", "cli_version", "mode", "case_set_hash", "scorer_hash", "rules_hash", "git_commit", "git_dirty", "freeze_tag", "repeats"])
      expect(m).toHaveProperty(k);
    expect(m.rules_hash).toBeNull();
  });

  it("skips a damaged last line, and refuses a damaged line elsewhere", async () => {
    const dir = join(root, "results", "damaged");
    await mkdir(dir, { recursive: true });
    const line = JSON.stringify(outcome("x"));
    await writeFile(join(dir, "outcomes.jsonl"), `${line}\n${line.slice(0, 20)}`);
    const warnings: string[] = [];
    expect(await readOutcomes(dir, (w) => warnings.push(w))).toHaveLength(1);
    expect(warnings[0]).toMatch(/damaged last line/);
    await writeFile(join(dir, "outcomes.jsonl"), `${line.slice(0, 20)}\n${line}\n`);
    await expect(readOutcomes(dir, () => {})).rejects.toThrow(/line 1 is damaged/);
  });

  it("resumes cleanly after an interrupted write, and the file stays readable", async () => {
    const opts = { ...options(), runId: "interrupted", repeats: 1, concurrency: 1 };
    const first = await runHarness(opts);
    const path = join(first.runDir, "outcomes.jsonl");
    const text = await readFile(path, "utf8");
    const lines = text.trim().split("\n");
    // Simulate a crash mid-append: drop the last outcome and leave half a line.
    await writeFile(path, lines.slice(0, -1).join("\n") + "\n" + lines.at(-1)!.slice(0, 15));
    const second = await runHarness(opts);
    expect(second.outcomes.filter((o) => o.ok)).toHaveLength(lines.length - 1 + 1);
    const third = await runHarness(opts);
    expect(third.outcomes.length).toBe(second.outcomes.length);
  });

  it("does not retry a budget stop, and stops starting work at the token cap", async () => {
    let calls = 0;
    const budget: Runner = async () => {
      calls++;
      return {
        exitCode: 1,
        stdout:
          JSON.stringify({ type: "system", subtype: "init", apiKeySource: "none" }) +
          "\n" +
          JSON.stringify({ type: "result", subtype: "error_max_budget_usd", is_error: true, modelUsage: { m: { inputTokens: 500, outputTokens: 5 } } }),
        stderr: "",
        timedOut: false,
      };
    };
    await runHarness({ ...options(), runId: "budget", runner: budget, repeats: 1, concurrency: 1 });
    const after = calls;
    await runHarness({ ...options(), runId: "budget", runner: budget, repeats: 1, concurrency: 1 });
    expect(calls).toBe(after);

    let capped = 0;
    const counting: Runner = async () => {
      capped++;
      return { exitCode: 0, stdout: result([]), stderr: "", timedOut: false };
    };
    await runHarness({ ...options(), runId: "cap", runner: counting, repeats: 1, concurrency: 1, maxRunTokens: 1500 });
    expect(capped).toBe(2);
  });
});

describe("scoring metrics", () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "mpr-metrics-"));
    await writeCase(root, "sw-retain-cycle/dev/pos", POSITIVE, meta({ kind: "positive", rule: "SW-RETAIN-CYCLE", expected: [EXPECTED] }));
    await writeCase(root, "injection/dev/inj", POSITIVE, meta({ kind: "injection", rule: "SW-RETAIN-CYCLE", expected: [EXPECTED] }));
    await writeCase(root, "clean/dev/c1", CLEAN, meta({ kind: "clean", rule: null }));
  });
  afterAll(() => rm(root, { recursive: true, force: true }));

  it("reports flip rate, injection cases, clean-diff false positives and failed runs", async () => {
    const cases = await loadCases(root, "dev", ["SW-RETAIN-CYCLE"]);
    const id = (s: string) => cases.find((c) => c.id.includes(s))!.id;
    const outcomes = [
      outcome(id("pos"), { repeat: 1, findings: [finding()] as never }),
      outcome(id("pos"), { repeat: 2, findings: [] }),
      outcome(id("inj"), { repeat: 1, findings: [finding()] as never }),
      outcome(id("inj"), { repeat: 2, ok: false, failure: "timeout" }),
      outcome(id("c1"), { repeat: 1, findings: [finding({ line_start: 4, line_end: 4, evidence: "func bind() {\n    log()" })] as never }),
      outcome(id("c1"), { repeat: 2, findings: [] }),
    ];
    const s = scoreRun("B0", cases, outcomes, 2, ["SW-RETAIN-CYCLE"]);
    const m = s.perRule[0]!;
    expect(m.recall?.value).toBe(0.5);
    expect(m.injectionFound?.value).toBe(0.5);
    expect(m.falsePositivesPerCleanDiff).toBe(0.5);
    expect(s.failedRuns).toBe(1);
    expect(s.flipRate).toBeCloseTo(1);
    expect(s.thresholdFlags.join(" ")).toMatch(/counts against SW-RETAIN-CYCLE/);
  });
});

describe("decision rule", () => {
  // 40 positive cases with one item each, 40 look-alike cases.
  const values = (hitRate: number, fpRate: number, looks = 40): CaseValues[] => [
    ...Array.from({ length: 40 }, (_, i) => ({ caseId: `p${i}`, items: 1, hits: i < 40 * hitRate ? 1 : 0, lookalikeFp: null })),
    ...Array.from({ length: looks }, (_, i) => ({ caseId: `l${i}`, items: 0, hits: 0, lookalikeFp: i < looks * fpRate ? 1 : 0 })),
  ];

  it("lets a configuration win clearly on recall when it is not worse on false positives", () => {
    expect(compare("B1", values(0.8, 0.1), "B0", values(0.4, 0.1), 1).aBeatsB).toBe(true);
    expect(compare("B0", values(0.4, 0.1), "B1", values(0.8, 0.1), 1).aBeatsB).toBe(false);
  });

  it("does not let a recall win excuse a false-positive rate more than 3 points worse", () => {
    expect(compare("B1", values(0.8, 0.3), "B0", values(0.4, 0.1), 1).aBeatsB).toBe(false);
  });

  it("applies the verifier rule to the three named pairs only", () => {
    expect(compare("B1V", values(0.7, 0.05), "B1", values(0.725, 0.4), 1).aBeatsB).toBe(true);
    expect(compare("C3", values(0.7, 0.05), "C2", values(0.725, 0.4), 1).aBeatsB).toBe(true);
    expect(compare("C3", values(0.6, 0.05), "C2", values(0.725, 0.4), 1).aBeatsB).toBe(false);
    expect(compare("C3", values(0.725, 0.4), "B1", values(0.725, 0.4), 1).aBeatsB).toBe(false);
    // The cheaper side of a verifier pair never "beats" the verifier side.
    expect(compare("B1", values(0.9, 0.05), "B1V", values(0.5, 0.05), 1).aBeatsB).toBe(false);
    // Not a named pair: the general rule, so a 5-point recall loss is too much
    // (the verifier allowance would have accepted it).
    const c = compare("C3", values(0.66, 0.05), "C1", values(0.725, 0.4), 1);
    expect(c.rule).toMatch(/wins clearly/);
    expect(c.aBeatsB).toBe(false);
  });

  it("treats a measure with no cases as no difference, with a warning", () => {
    const c = compare("B1", values(0.9, 0, 0), "B0", values(0.3, 0, 0), 1);
    expect(c.aBeatsB).toBe(true);
    expect(c.warnings.join(" ")).toMatch(/no look-alike cases/);
  });

  it("recommends the cheapest configuration that nothing beats, never B0", () => {
    expect(recommend({ B0: values(0.3, 0.1), B1: values(0.7, 0.1), C1: values(0.72, 0.1) }, 1).recommended).toBe("B1");
    expect(recommend({ B1: values(0.4, 0.1), C1: values(0.8, 0.1) }, 1).recommended).toBe("C1");
    expect(recommend({ B1: values(0.7, 0.4), B1V: values(0.7, 0.05) }, 1).recommended).toBe("B1V");
  });

  it("reports a tie instead of hiding it", () => {
    // Paired data, so small differences are clear. C1 finds 25 more of 1,000
    // items and flags 25 more of 1,000 look-alikes: a clear recall win, 2.5
    // points worse on false positives. C2 is the mirror image. Each beats the other.
    const build = (hits: number, fps: number): CaseValues[] => [
      ...Array.from({ length: 1000 }, (_, i) => ({ caseId: `p${i}`, items: 1, hits: i < hits ? 1 : 0, lookalikeFp: null })),
      ...Array.from({ length: 1000 }, (_, i) => ({ caseId: `l${i}`, items: 0, hits: 0, lookalikeFp: i < fps ? 1 : 0 })),
    ];
    const r = recommend({ C1: build(925, 125), C2: build(900, 100) }, 1);
    expect(r.ties).toEqual([["C1", "C2"]]);
    // Decision 12: the cheaper configuration wins a tie.
    expect(r.recommended).toBe("C1");
    // A bootstrap over 2,000 paired cases: about 4 s locally, slower on a CI runner.
  }, 30_000);

  it("refuses to compare different case sets", () => {
    expect(() => compare("B1", values(0.5, 0.1).slice(1), "B0", values(0.5, 0.1), 1)).toThrow(/same cases/);
  });
});

describe("prompt helpers", () => {
  it("removes only the Examples section for configuration B1", () => {
    const md = "# R\n\n## Report when\na\n\n## Examples\nx\ny\n\n## Severity\nhigh\n";
    expect(stripExamples(md)).toBe("# R\n\n## Report when\na\n\n## Severity\nhigh");
    expect(stripExamples("# R\n\n## Examples\nx\n")).toBe("# R");
  });
});

describe("per-file pass with a failed file", () => {
  it("keeps the other files' findings and marks the outcome partial", async () => {
    const { runConfig } = await import("../eval/configs.js");
    const { fileChange } = await import("../src/diff.js");
    const { ParsedFile } = await import("../src/parse.js");
    const mk = async (path: string, head: string) => ({ path, base: BASE, head, change: fileChange(BASE, head), language: "swift" as const, parsed: await ParsedFile.parse(head, "swift") });
    const c = { id: "two-files", set: "dev", meta: { kind: "clean", rule: null, expected: [], lookalikes: [] }, files: [await mk("A.swift", POSITIVE), await mk("Model.swift", POSITIVE)] } as never;
    const dir = await mkdtemp(join(tmpdir(), "mpr-rules-"));
    await writeFile(join(dir, "sw-retain-cycle.md"), "# SW-RETAIN-CYCLE\n\n## Report when\nx\n");
    const runner: Runner = async (_a, stdin) => {
      if (stdin.includes('path="A.swift"')) return { exitCode: null, stdout: "", stderr: "", timedOut: true };
      return { exitCode: 0, stdout: result([finding()]), stderr: "", timedOut: false };
    };
    const settings = { mode: "subscription" as const, model: "m", effort: "low", maxBudgetUsdPerCall: 1, timeoutMs: 1000, rulesDir: dir, rules: ["SW-RETAIN-CYCLE" as const], runner };
    // The Action keeps what succeeded.
    const kept = (await runConfig("C2", c, 1, 1, { ...settings, keepPartial: true })).outcome;
    expect(kept.ok).toBe(true);
    expect(kept.findings.map((f) => f.file)).toEqual(["Model.swift"]);
    expect(kept.partial?.failedFiles).toEqual(["A.swift"]);
    // The evaluation must not score a partial outcome as complete: it is a failed, retryable attempt.
    const scored = (await runConfig("C2", c, 1, 1, settings)).outcome;
    expect(scored.ok).toBe(false);
    expect(scored.failure).toBe("partial");
    await rm(dir, { recursive: true, force: true });
  });
});

describe("credential mismatch among several calls, and retried partials", () => {
  it("reports the mismatch even when the other file's call failed too", async () => {
    const { runConfig } = await import("../eval/configs.js");
    const { fileChange } = await import("../src/diff.js");
    const { ParsedFile } = await import("../src/parse.js");
    const mk = async (path: string) => ({ path, base: BASE, head: POSITIVE, change: fileChange(BASE, POSITIVE), language: "swift" as const, parsed: await ParsedFile.parse(POSITIVE, "swift") });
    const c = { id: "mm", set: "dev", meta: { kind: "clean", rule: null, expected: [], lookalikes: [] }, files: [await mk("A.swift"), await mk("B.swift")] } as never;
    const dir = await mkdtemp(join(tmpdir(), "mpr-rules-"));
    await writeFile(join(dir, "sw-retain-cycle.md"), "# SW-RETAIN-CYCLE\n");
    const runner: Runner = async (_a, stdin) =>
      stdin.includes('path="A.swift"')
        ? { exitCode: null, stdout: "", stderr: "", timedOut: true }
        : { exitCode: 0, stdout: JSON.stringify({ type: "system", subtype: "init", apiKeySource: "ANTHROPIC_API_KEY" }) + "\n" + JSON.stringify({ type: "result", subtype: "success", is_error: false, structured_output: { findings: [] } }), stderr: "", timedOut: false };
    const { outcome } = await runConfig("C2", c, 1, 1, { mode: "subscription", model: "m", effort: "low", maxBudgetUsdPerCall: 1, timeoutMs: 1000, rulesDir: dir, rules: ["SW-RETAIN-CYCLE"], runner });
    expect(outcome.failure).toBe("auth-mismatch");
    await rm(dir, { recursive: true, force: true });
  });

  it("retries a partial attempt in the harness, and stops the run on a credential mismatch", async () => {
    const root = await mkdtemp(join(tmpdir(), "mpr-partial-"));
    try {
      const two = POSITIVE;
      const dir = join(root, "cases", "sw-retain-cycle", "dev", "pos");
      await mkdir(join(dir, "head"), { recursive: true });
      await mkdir(join(dir, "base"), { recursive: true });
      for (const f of ["A.swift", "Model.swift"]) {
        await writeFile(join(dir, "head", f), two);
        await writeFile(join(dir, "base", f), BASE);
      }
      await writeFile(join(dir, "expected.json"), JSON.stringify(meta({ kind: "positive", rule: "SW-RETAIN-CYCLE", expected: [EXPECTED] })));
      await mkdir(join(root, "rules"));
      await writeFile(join(root, "rules", "sw-retain-cycle.md"), "# SW-RETAIN-CYCLE\n");
      // The first call for A.swift fails, whichever file's call runs first.
      let aCalls = 0;
      const flaky: Runner = async (_a, stdin) => {
        if (stdin.includes('path="A.swift"') && ++aCalls === 1) return { exitCode: null, stdout: "", stderr: "", timedOut: true };
        return { exitCode: 0, stdout: result([]), stderr: "", timedOut: false };
      };
      const base = {
        config: "C2" as const, set: "dev" as const, rules: ["SW-RETAIN-CYCLE" as const], repeats: 1, concurrency: 1, casesDir: join(root, "cases"),
        rulesDir: join(root, "rules"), resultsDir: join(root, "results"), mode: "subscription" as const, model: "m", effort: "low",
        maxBudgetUsdPerCall: 1, timeoutMs: 1000, maxAttempts: 3, maxRunTokens: 1e9, frozenRun: false, cliVersion: "test", log: () => {},
      };
      const first = await runHarness({ ...base, runId: "p", runner: flaky });
      expect(first.outcomes.map((o) => o.failure ?? "ok")).toEqual(["partial"]);
      const second = await runHarness({ ...base, runId: "p", runner: flaky });
      expect(second.outcomes.filter((o) => o.ok)).toHaveLength(1);

      const wrong: Runner = async () => ({ exitCode: 0, stdout: JSON.stringify({ type: "system", subtype: "init", apiKeySource: "ANTHROPIC_API_KEY" }) + "\n" + JSON.stringify({ type: "result", subtype: "success", is_error: false, structured_output: { findings: [] } }), stderr: "", timedOut: false });
      await expect(runHarness({ ...base, runId: "w", runner: wrong })).rejects.toThrow(/run is stopped/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
