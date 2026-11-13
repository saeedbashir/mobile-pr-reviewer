import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Runner } from "../src/claude.js";
import { CANARY, loadCase, loadCases } from "../eval/cases.js";
import type { Outcome } from "../eval/configs.js";
import { readOutcomes, runHarness } from "../eval/run.js";
import { caseValues, compare, matches, recommend, scoreCaseRun, scoreRun, type CaseValues } from "../eval/score.js";
import { pairedBootstrap, wilson } from "../eval/stats.js";

// Harness fixtures only: minimal code shapes that exercise the scorer's paths.
// They are not evaluation cases and carry no claim about any rule.
const BASE = `final class Model {
  var bag = Set<AnyCancellable>()
  func bind() {
  }
}
`;
const POSITIVE = `final class Model {
  var bag = Set<AnyCancellable>()
  func bind() {
    source.sink { value in
      self.value = value
    }
    .store(in: &bag)
  }
}
`;
const LOOKALIKE = POSITIVE.replace("{ value in", "{ [weak self] value in").replace("self.value", "self?.value");
const CLEAN = BASE.replace("  func bind() {\n  }", "  func bind() {\n    log()\n  }");

const meta = (over: object) => ({ canary: CANARY, author: "owner", composite: false, lookalikes: [], expected: [], ...over });

async function writeCase(root: string, rel: string, head: string, m: object, base: string | null = BASE) {
  const dir = join(root, rel);
  await mkdir(join(dir, "head"), { recursive: true });
  await writeFile(join(dir, "head", "Model.swift"), head);
  if (base !== null) {
    await mkdir(join(dir, "base"), { recursive: true });
    await writeFile(join(dir, "base", "Model.swift"), base);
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

const result = (findings: object[]) =>
  JSON.stringify({
    type: "result",
    subtype: "success",
    is_error: false,
    duration_ms: 1000,
    num_turns: 2,
    total_cost_usd: 0.01,
    session_id: "s",
    modelUsage: { m: { inputTokens: 10, outputTokens: 5, costUSD: 0.01, costBasis: "list" } },
    structured_output: { findings },
  });

describe("statistics", () => {
  it("computes a Wilson interval", () => {
    const w = wilson(15, 20);
    expect(w.low).toBeCloseTo(0.5313, 3);
    expect(w.high).toBeCloseTo(0.8881, 3);
    expect(wilson(0, 0)).toEqual({ low: 0, high: 1 });
  });

  it("bootstraps reproducibly", () => {
    const xs = [1, 0, 1, 1, 0, 1, 0, 1];
    const stat = (idx: number[]) => idx.reduce((a, i) => a + xs[i]!, 0) / idx.length;
    const a = pairedBootstrap(xs.length, stat, 2000, 7);
    expect(pairedBootstrap(xs.length, stat, 2000, 7)).toEqual(a);
    expect(a.point).toBeCloseTo(0.625);
    expect(a.low).toBeLessThan(a.point);
    expect(a.high).toBeGreaterThan(a.point);
  });
});

describe("case loading and matching", () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "mpr-cases-"));
  });
  afterAll(() => rm(root, { recursive: true, force: true }));

  it("validates case metadata", async () => {
    await writeCase(root, "bad/dev/no-expected", POSITIVE, meta({ kind: "positive", rule: "SW-RETAIN-CYCLE" }));
    await expect(loadCase(join(root, "bad/dev/no-expected"), "x", "dev")).rejects.toThrow(/no expected finding/);
    await writeCase(
      root,
      "bad/test/ai",
      POSITIVE,
      meta({ kind: "positive", rule: "SW-RETAIN-CYCLE", author: "ai-assisted", expected: [{ rule: "SW-RETAIN-CYCLE", file: "Model.swift", anchor_line: 4, line_start: 4, line_end: 6 }] }),
    );
    await expect(loadCase(join(root, "bad/test/ai"), "x", "test")).rejects.toThrow(/written by a person/);
    await writeCase(root, "bad/dev/canary", POSITIVE, { ...meta({ kind: "clean", rule: null }), canary: "nope" });
    await expect(loadCase(join(root, "bad/dev/canary"), "x", "dev")).rejects.toThrow();
    await writeCase(
      root,
      "bad/dev/wrong-rule",
      POSITIVE,
      meta({ kind: "positive", rule: "RN-ASYNC-RACE", expected: [{ rule: "RN-ASYNC-RACE", file: "Model.swift", anchor_line: 4, line_start: 4, line_end: 4 }] }),
    );
    await expect(loadCase(join(root, "bad/dev/wrong-rule"), "x", "dev")).rejects.toThrow(/does not apply/);
  });

  it("matches by construct, by anchor line, and counts duplicates once", async () => {
    await writeCase(
      root,
      "m/dev/pos",
      POSITIVE,
      meta({ kind: "positive", rule: "SW-RETAIN-CYCLE", expected: [{ rule: "SW-RETAIN-CYCLE", file: "Model.swift", anchor_line: 4, line_start: 4, line_end: 6 }] }),
    );
    const c = await loadCase(join(root, "m/dev/pos"), "m/dev/pos", "dev");
    const e = c.meta.expected[0]!;
    expect(matches(c, finding({ line_start: 5, line_end: 5, evidence: "self.value = value" }) as never, e)).toBe(true);
    expect(matches(c, finding({ line_start: 7, line_end: 7 }) as never, e)).toBe(false);
    expect(matches(c, finding({ rule_id: "IAP-TXN-LIFECYCLE" }) as never, e)).toBe(false);
    const outcome: Outcome = {
      config: "B0",
      caseId: c.id,
      repeat: 1,
      attempt: 1,
      ok: true,
      findings: [finding(), finding({ line_start: 5, line_end: 5 })] as never,
      preExisting: [],
      droppedGrounding: [],
      other: [],
      outOfScope: [],
      calls: [],
      costUsd: 0,
      durationMs: 0,
    };
    const cr = scoreCaseRun(c, 1, [outcome]);
    expect(cr.hits).toEqual([0]);
    expect(cr.falsePositives).toHaveLength(0);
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
  });
});

describe("harness end to end with a fake model", () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "mpr-harness-"));
    const cases = join(root, "cases");
    await writeCase(
      cases,
      "sw-retain-cycle/dev/pos-1",
      POSITIVE,
      meta({ kind: "positive", rule: "SW-RETAIN-CYCLE", expected: [{ rule: "SW-RETAIN-CYCLE", file: "Model.swift", anchor_line: 4, line_start: 4, line_end: 6 }] }),
    );
    await writeCase(
      cases,
      "sw-retain-cycle/dev/look-1",
      LOOKALIKE,
      meta({ kind: "lookalike", rule: "SW-RETAIN-CYCLE", lookalikes: [{ rule: "SW-RETAIN-CYCLE", file: "Model.swift", anchor_line: 4 }] }),
    );
    await writeCase(cases, "clean/dev/clean-1", CLEAN, meta({ kind: "clean", rule: null }));
  });
  afterAll(() => rm(root, { recursive: true, force: true }));

  // The fake answers by what is in the prompt. On the positive case it first
  // quotes evidence that is not in the file, so the grounding retry runs.
  let cleanFailures = 0;
  const fake: Runner = async (_args, stdin) => {
    const out = (s: string) => ({ exitCode: 0, stdout: s, stderr: "", timedOut: false });
    if (stdin.includes("[weak self]")) return out(result([finding({ evidence: "source.sink { [weak self] value in" })]));
    if (stdin.includes("source.sink")) {
      if (stdin.includes("failed automatic checks")) return out(result([finding()]));
      return out(result([finding({ evidence: "self.value = nil" })]));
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
    frozenRun: false,
    runner: fake,
    cliVersion: "test",
    log: () => {},
  });

  it("runs, stores raw outputs, retries grounding once, and resumes failed work", async () => {
    const first = await runHarness(options());
    const failed = first.outcomes.filter((o) => !o.ok);
    expect(failed).toHaveLength(1);
    const pos = first.outcomes.find((o) => o.caseId.includes("pos-1") && o.repeat === 1)!;
    expect(pos.calls).toHaveLength(2);
    expect(pos.findings).toHaveLength(1);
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
    expect(score.thresholdFlags.join(" ")).toMatch(/look-alike false-positive rate 100.0% is over 10%/);
  });

  it("refuses a resume with different settings, and the test set without --frozen-run", async () => {
    await expect(runHarness({ ...options(), model: "other" })).rejects.toThrow(/different model/);
    await expect(runHarness({ ...options(), set: "test", runId: "t2" })).rejects.toThrow(/run once/);
    await expect(runHarness({ ...options(), config: "C3" as never, runId: "t3" })).rejects.toThrow(/not built yet/);
  });

  it("keeps the meta needed to reproduce a score", async () => {
    const m = JSON.parse(await readFile(join(root, "results", "runs", "t1", "meta.json"), "utf8"));
    for (const k of ["model", "effort", "cli_version", "mode", "case_set_hash", "scorer_hash", "git_commit", "repeats"]) expect(m).toHaveProperty(k);
  });
});

describe("decision rule", () => {
  // 40 positive cases with one item each, 40 look-alike cases.
  const values = (hitRate: number, fpRate: number): CaseValues[] => [
    ...Array.from({ length: 40 }, (_, i) => ({ caseId: `p${i}`, items: 1, hits: i < 40 * hitRate ? 1 : 0, lookalikeFp: null })),
    ...Array.from({ length: 40 }, (_, i) => ({ caseId: `l${i}`, items: 0, hits: 0, lookalikeFp: i < 40 * fpRate ? 1 : 0 })),
  ];

  it("lets a configuration win clearly on recall when it is not worse on false positives", () => {
    expect(compare("B1", values(0.8, 0.1), "B0", values(0.4, 0.1), 1).aBeatsB).toBe(true);
    expect(compare("B0", values(0.4, 0.1), "B1", values(0.8, 0.1), 1).aBeatsB).toBe(false);
  });

  it("does not let a recall win excuse a false-positive rate more than 3 points worse", () => {
    expect(compare("B1", values(0.8, 0.3), "B0", values(0.4, 0.1), 1).aBeatsB).toBe(false);
  });

  it("makes a verifier win on false positives and allows it 5 points of recall", () => {
    expect(compare("C3", values(0.7, 0.05), "C1", values(0.725, 0.4), 1).aBeatsB).toBe(true);
    expect(compare("C3", values(0.6, 0.05), "C1", values(0.725, 0.4), 1).aBeatsB).toBe(false);
    expect(compare("C3", values(0.725, 0.4), "C1", values(0.725, 0.4), 1).aBeatsB).toBe(false);
  });

  it("recommends the cheapest configuration that nothing beats, never B0", () => {
    expect(recommend({ B0: values(0.3, 0.1), B1: values(0.7, 0.1), C1: values(0.72, 0.1) }, 1).recommended).toBe("B1");
    expect(recommend({ B1: values(0.4, 0.1), C1: values(0.8, 0.1) }, 1).recommended).toBe("C1");
  });

  it("refuses to compare different case sets", () => {
    expect(() => compare("B1", values(0.5, 0.1).slice(1), "B0", values(0.5, 0.1), 1)).toThrow(/same cases/);
  });

  it("derives per-case values from outcomes", () => {
    expect(caseValues([], [], 1, [])).toEqual([]);
  });
});
