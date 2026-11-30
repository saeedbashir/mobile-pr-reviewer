import { describe, expect, it } from "vitest";
import { pickFresh } from "../eval/bugfix.js";
import {
  agreement, distinctFindings, Erratum, inFreshWindow, Label, labelProblems, pickEligible, scoreFresh, secondSample, unlabelled,
  type Distinct, type LabelValue,
} from "../eval/bugfix-fresh.js";
import type { Outcome } from "../eval/configs.js";

// Made-up pull requests and findings only.
const RULE = "SW-RETAIN-CYCLE";
const finding = (evidence: string, over: object = {}) =>
  ({ rule_id: RULE, file: "A.swift", line_start: 1, line_end: 2, evidence, explanation: "x", ...over }) as Outcome["findings"][number];
const outcome = (caseId: string, findings: Outcome["findings"], over: Partial<Outcome> = {}): Outcome => ({
  config: "B1", caseId, repeat: 1, attempt: 1, ok: true, findings, preExisting: [], droppedGrounding: [],
  other: [], outOfScope: [], calls: [], costUsd: 0, durationMs: 0, ...over,
});
const target = (repo: string, n: number) => ({ id: `${repo}#${n}`, repo });
const label = (d: Distinct, value: LabelValue, labeller: Label["labeller"] = "owner"): Label => ({ key: d.key, labeller, label: value, at: "now" });

/** n findings, spread over some repositories, each on its own pull request. */
function setup(n: number, repos = 5) {
  const targets = Array.from({ length: n }, (_, i) => target(`made-up/app${i % repos}`, i));
  const outcomes = targets.map((t, i) => outcome(t.id, [finding(`code ${i}`)]));
  return { targets, outcomes, all: distinctFindings(targets, outcomes) };
}

describe("choosing new pull requests", () => {
  it("takes only those merged in the four weeks after the freeze, to the second", () => {
    const frozen = "2030-01-01T10:00:00.000Z";
    expect(
      ["2030-01-01T10:00:00Z", "2030-01-01T10:00:01Z", "2030-01-29T10:00:00Z", "2030-01-29T10:00:01Z", "bad"].map((t) => inFreshWindow(t, frozen)),
    ).toEqual([false, true, true, false, false]);
  });

  it("picks exactly what the protocol's order gives, with fewer checks", async () => {
    const prs = Array.from({ length: 60 }, (_, i) => ({ repo: `r/${"abcd"[i % 4]!}`, number: i }));
    const eligible = (p: { number: number }) => p.number % 3 !== 0;
    for (const limit of [1, 7, 25, 100]) {
      let checks = 0;
      const picked = await pickEligible(
        prs,
        async (p) => {
          checks++;
          return eligible(p) ? p : null;
        },
        limit,
      );
      expect(picked).toEqual(pickFresh(prs.filter(eligible), limit));
      if (limit === 1) expect(checks).toBeLessThan(prs.length);
    }
    expect(await pickEligible([], async () => 1)).toEqual([]);
    expect(await pickEligible(prs, async () => null)).toEqual([]);
  });
});

describe("distinct findings", () => {
  it("counts one problem once per repository, ignoring spacing, and keeps the first pull request", () => {
    const targets = [target("r/a", 2), target("R/A", 1), target("r/b", 3)];
    const outcomes = [
      outcome("R/A#1", [finding("let  x =\n 1")]),
      outcome("r/a#2", [finding("let x = 1"), finding("let x = 1", { line_start: 9, line_end: 9 }), finding("let x = 1", { rule_id: "other" })]),
      outcome("r/b#3", [finding("let x = 1"), finding("let x = 1", { file: "B.swift" })]),
    ];
    const all = distinctFindings(targets, outcomes);
    expect(all).toHaveLength(3);
    expect(all.find((d) => d.repo === "r/a")).toMatchObject({ target: "r/a#2", alsoIn: ["R/A#1"] });
  });

  it("leaves out failed reviews", () => {
    expect(distinctFindings([target("r/a", 1)], [outcome("r/a#1", [finding("x")], { ok: false, failure: "timeout" })])).toEqual([]);
  });
});

describe("labelling", () => {
  it("gives the second labeller at least 20%, the same each time and whatever the owner labelled", () => {
    const { all } = setup(21);
    expect(secondSample(all)).toHaveLength(5);
    expect(secondSample([...all].reverse())).toEqual(secondSample(all));
    const owner = all.map((d) => label(d, "true"));
    expect(unlabelled(all, owner, "owner")).toEqual([]);
    expect(unlabelled(all, owner, "second")).toEqual(unlabelled(all, [], "second"));
  });

  it("accepts only a person's label, and refuses unknown, repeated or out-of-sample ones", () => {
    const { all } = setup(10);
    expect(Label.safeParse({ ...label(all[0]!, "true"), labeller: "ai-reviewer" }).success).toBe(false);
    expect(Erratum.safeParse({ key: all[0]!.key, label: "true", reason: "", at: "now" }).success).toBe(false);
    const outside = all.find((d) => !secondSample(all).includes(d))!;
    const bad = [label(all[0]!, "true"), label(all[0]!, "false"), label({ ...all[0]!, key: "0".repeat(64) }, "true"), label(outside, "true", "second")];
    const problems = labelProblems(all, bad, [{ key: all[1]!.key, label: "false", reason: "r", at: "now" }]).join("\n");
    for (const text of ["labelled twice by owner", "not a finding from this run", "not in the second labeller's sample", "no label from the owner"]) expect(problems).toContain(text);
  });

  it("measures agreement, with kappa", () => {
    const { all } = setup(4);
    const pair = (i: number, a: LabelValue, b: LabelValue) => [label(all[i]!, a), label(all[i]!, b, "second")];
    expect(agreement([label(all[0]!, "true")])).toBeNull();
    // Agreement 3 in 4. By chance: 2/4 x 1/4 + 2/4 x 3/4 = 0.5. Kappa: (0.75 - 0.5) / 0.5.
    expect(agreement([...pair(0, "true", "true"), ...pair(1, "true", "false"), ...pair(2, "false", "false"), ...pair(3, "false", "false")])).toEqual({
      compared: 4, agreed: 3, kappa: 0.5,
    });
    expect(agreement(pair(0, "false", "false"))).toEqual({ compared: 1, agreed: 1, kappa: null });
  });
});

describe("the false-alarm score", () => {
  const score = (n: number, isTrue: number, plausible = 0, repos = 5) => {
    const { targets, outcomes, all } = setup(n, repos);
    const labels = all.map((d, i) => label(d, i < isTrue ? "true" : i < isTrue + plausible ? "plausible" : "false"));
    return { ...scoreFresh(targets, outcomes, labels, []).labelled.find((r) => r.rule === RULE)! };
  };

  it("needs 20 findings, counts plausible as false, and applies the thresholds exactly", () => {
    expect(score(19, 19)).toMatchObject({ precision: null, status: "not yet validated on real code" });
    expect(score(20, 16).status).toBe("meets target");
    expect(score(20, 15).status).toBe("below target");
    expect(score(20, 14).status).toBe("below target");
    expect(score(20, 13).status).toBe("removed");
    expect(score(20, 13, 7)).toMatchObject({ true: 13, plausible: 7, false: 0, status: "removed", precision: { value: 0.65 } });
  });

  it("uses the Wilson interval only when every result is the same", () => {
    const same = score(20, 0).precision!;
    expect(same).toMatchObject({ value: 0, low: 0, method: "wilson" });
    expect(same.high).toBeGreaterThan(0.1);
    expect(score(20, 10).precision!.method).toBe("repository bootstrap");
  });

  it("does not count failed reviews as clean, and gives both rates", () => {
    const targets = [1, 2, 3, 4].map((n) => target("r/a", n));
    const outcomes = [
      outcome("r/a#1", [finding("x")]),
      outcome("r/a#2", [finding("x")]),
      outcome("r/a#3", [], { ok: false, failure: "no-result" }),
      outcome("r/a#3", [], { attempt: 2 }),
      outcome("r/a#4", [], { ok: false, failure: "timeout" }),
    ];
    const labels = distinctFindings(targets, outcomes).map((d) => label(d, "true"));
    const r = scoreFresh(targets, outcomes, labels, []);
    expect(r).toMatchObject({ selected: 4, reviewed: 3, reported: 2, distinct: 1, withErrata: null, agreement: null });
    expect(r.reportedPer100).toBeCloseTo(66.67, 1);
    expect(r.distinctPer100).toBeCloseTo(33.33, 1);
    expect(scoreFresh([target("r/a", 4)], outcomes, [], [])).toMatchObject({ reviewed: 0, reportedPer100: null });
  });

  it("keeps the original score beside the corrected one", () => {
    const { targets, outcomes, all } = setup(20);
    const labels = all.map((d, i) => label(d, i < 16 ? "true" : "false"));
    const r = scoreFresh(targets, outcomes, labels, [{ key: all[0]!.key, label: "false", reason: "misread", at: "later" }]);
    expect(r.labelled.find((x) => x.rule === RULE)).toMatchObject({ true: 16, status: "meets target" });
    expect(r.withErrata!.find((x) => x.rule === RULE)).toMatchObject({ true: 15, status: "below target" });
  });

  it("refuses until every label is in", () => {
    const { targets, outcomes, all } = setup(10);
    const owner = all.map((d) => label(d, "true"));
    expect(() => scoreFresh(targets, outcomes, owner.slice(1), [])).toThrow(/1 finding\(s\) to label/);
    const sample = secondSample(all);
    expect(() => scoreFresh(targets, outcomes, [...owner, label(sample[0]!, "true", "second")], [])).toThrow(/second labeller still has 1/);
    expect(scoreFresh(targets, outcomes, [...owner, ...sample.map((d) => label(d, "true", "second"))], []).agreement).toMatchObject({ compared: 2, agreed: 2 });
  });
});
