import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  casesOf, caseId, Decision, decisionHash, makeSheet, ownerCheck, screeningProblems, type FullCase, type Verdict,
} from "../eval/bugfix-records.js";
import {
  ACTION_DEFAULTS, afterAttempt, findMatches, NOT_RUN, Paused, runReviews, scoreRecall, targetsOf, type Loaded, type Target,
} from "../eval/bugfix-run.js";
import type { Outcome } from "../eval/configs.js";
import { readOutcomes } from "../eval/run.js";
import { VERSION_1_RULES } from "../src/rules.js";
import { caseProblems, isAncestor, selectAt } from "../scripts/bugfix-repo.js";

// Made-up records, pull requests and code only: no real bug fix is used here.
const RULE = "SW-RETAIN-CYCLE" as const;
const sha = (n: number) => n.toString(16).padStart(40, "0");
const record = (over: object = {}) => ({
  bug: "b", original_pr: 1, introduced_by: sha(3), base: sha(1), head: sha(2), file: "A.swift",
  anchor_line: 2, line_start: 2, line_end: 4, scope: "in_scope", absent_then_present: "The closure is added here.", ...over,
});
const accepted = (i: number, over: object = {}): Decision =>
  Decision.parse({
    repo: `made-up/app${i}`, number: i, decision: "accepted", reason: "fits the class",
    evidence: [`https://github.com/made-up/app${i}/pull/${i}`], screener: "test", cases: [record({ original_pr: i + 100 })], ...over,
  });
const rejected = (i: number, over: object = {}): Decision =>
  Decision.parse({ repo: `made-up/app${i}`, number: i, decision: "rejected", reason: "not traceable", evidence: [], screener: "test", cases: [], ...over });
const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);

describe("screening records", () => {
  it("refuses incomplete or contradictory records", () => {
    expect(() => accepted(1, { cases: [] })).toThrow(/has no case/);
    expect(() => accepted(1, { evidence: [] })).toThrow(/no developer description/);
    expect(() => accepted(1, { evidence: ["https://example.com/x"] })).toThrow(/github\.com/);
    expect(() => accepted(1, { cases: [record({ anchor_line: 9 })] })).toThrow(/anchor_line/);
    expect(() => accepted(1, { cases: [record(), record()] })).toThrow(/same bug/);
    expect(() => accepted(1, { author: "someone" })).toThrow();
    expect(() => rejected(1, { cases: [record()] })).toThrow(/rejected, but has a case/);
  });

  it("needs every candidate in order, until 30 cases or none left", () => {
    const c = (n: number) => range(1, n).map((i) => ({ repo: `made-up/app${i}`, number: i, bot: i === 2 }));
    expect(screeningProblems(RULE, c(3), [accepted(1), rejected(2), accepted(3)])).toEqual([]);
    expect(screeningProblems(RULE, c(3), [accepted(1)])[0]).toMatch(/2 candidates left/);
    expect(screeningProblems(RULE, c(3), [accepted(1), accepted(3)])[0]).toMatch(/candidate 2 is made-up\/app2#2/);
    expect(screeningProblems(RULE, c(2), [accepted(1), accepted(2)])[0]).toMatch(/bot/);
    const all = c(40).map((x) => (x.bot ? rejected(x.number) : accepted(x.number)));
    expect(screeningProblems(RULE, c(40), all.slice(0, 31))).toEqual([]);
    expect(screeningProblems(RULE, c(40), all.slice(0, 30))[0]).toMatch(/29 cases/);
  });
});

describe("the owner's check", () => {
  const start = () => ({ [RULE]: [...range(1, 20).map((i) => accepted(i)), ...range(101, 12).map((i) => rejected(i))] });
  const verdict = (id: string, hash: string, v: "correct" | "wrong" = "correct"): Verdict => ({ id, hash, verdict: v, checked_by: "owner", at: "now" });
  const all = (xs: { id: string; hash: string }[], wrong = 0) => xs.map((x, i) => verdict(x.id, x.hash, i < wrong ? "wrong" : "correct"));
  const replace = (s: { [RULE]: Decision[] }, i: number, d: Decision) => ({ [RULE]: s[RULE].map((x) => (x.number === i ? d : x)) });

  it("asks for 10 accepted and 10 rejected, then nothing more when they are right", () => {
    const s = start();
    const sheet = makeSheet(s);
    const first = ownerCheck(sheet, s, []);
    expect([first.toCheck.filter((t) => t.kind === "case").length, first.toCheck.filter((t) => t.kind === "rejected").length]).toEqual([10, 10]);
    expect(ownerCheck(sheet, s, all(first.toCheck))).toEqual({ toCheck: [], problems: [] });
  });

  it("needs a correction and a new check for one mistake, and every case checked for two", () => {
    const s = start();
    const sheet = makeSheet(s);
    const sample = ownerCheck(sheet, s, []).toCheck;
    const one = all(sample, 1);
    expect(ownerCheck(sheet, s, one).problems[0]).toMatch(/must be corrected or removed/);

    const n = Number(sample[0]!.id.match(/#(\d+):/)![1]);
    const fixed = replace(s, n, accepted(n, { cases: [record({ original_pr: n + 100, scope: "out_of_scope" })] }));
    const again = ownerCheck(sheet, fixed, one);
    expect(again.problems).toEqual([]);
    expect(again.toCheck.map((t) => t.id)).toEqual([sample[0]!.id]);
    expect(ownerCheck(sheet, fixed, [...one, ...all(again.toCheck)])).toEqual({ toCheck: [], problems: [] });
    // The mistake still counts after it is corrected: with a second one, all 20 cases need a check.
    const two = all(sample, 2);
    expect(ownerCheck(sheet, fixed, two).toCheck).toHaveLength(11);
    // Removing it is the other way to settle it.
    expect(ownerCheck(sheet, replace(s, n, rejected(n)), one)).toEqual({ toCheck: [], problems: [] });
  });

  it("needs a new check when a case, its evidence or its reason changes, and for every added case", () => {
    const s = start();
    const sheet = makeSheet(s);
    const done = all(ownerCheck(sheet, s, []).toCheck);
    const id = (i: number) => caseId(casesOf(RULE, s[RULE]).find((c) => c.fix === i)!);
    const unsampled = range(1, 20).find((i) => !sheet.rules[RULE]!.sample.accepted.includes(id(i)))!;
    for (const over of [{ reason: "changed" }, { evidence: ["https://github.com/made-up/other/issues/1"] }])
      expect(ownerCheck(sheet, replace(s, unsampled, accepted(unsampled, over)), done).toCheck.map((t) => t.id)).toEqual([id(unsampled)]);
    const added = { [RULE]: [...s[RULE], accepted(500)] };
    expect(ownerCheck(sheet, added, done).toCheck).toHaveLength(1);
  });

  it("does not let a sampled record change before it is checked", () => {
    const s = start();
    const sheet = makeSheet(s);
    const n = Number(sheet.rules[RULE]!.sample.accepted[0]!.match(/#(\d+):/)![1]);
    expect(ownerCheck(sheet, replace(s, n, accepted(n, { reason: "changed" })), []).problems[0]).toMatch(/changed before the owner checked/);
  });

  it("screens every rejected candidate again after two mistakes, and checks what is then accepted", () => {
    const s = start();
    const sheet = makeSheet(s);
    const sample = ownerCheck(sheet, s, []).toCheck;
    const cases = sample.filter((t) => t.kind === "case");
    const rej = sample.filter((t) => t.kind === "rejected");
    const verdicts = [...all(cases), ...all(rej, 2)];
    expect(ownerCheck(sheet, s, verdicts).problems.filter((p) => /screened again/.test(p))).toHaveLength(12);

    const wrong = rej.slice(0, 2).map((t) => Number(t.id.split("#")[1]));
    const redone = {
      [RULE]: s[RULE].map((d) => {
        if (d.number === wrong[0]) return accepted(d.number, { rescreened: true });
        if (d.number === wrong[1]) return rejected(d.number, { reason: "a preventive change, not a bug", rescreened: true });
        return d.decision === "rejected" ? { ...d, rescreened: true } : d;
      }),
    };
    const next = ownerCheck(sheet, redone, verdicts);
    expect(next.problems).toEqual([]);
    // The newly accepted case, and the rejection whose reason was corrected.
    expect(next.toCheck.map((t) => t.kind).sort()).toEqual(["case", "rejected"]);
    expect(ownerCheck(sheet, redone, [...verdicts, ...all(next.toCheck)])).toEqual({ toCheck: [], problems: [] });
  });

  it("ignores the rescreened mark when comparing decisions", () => {
    expect(decisionHash(rejected(1))).toBe(decisionHash(rejected(1, { rescreened: true })));
  });
});

const outcome = (over: Partial<Outcome> = {}): Outcome => ({
  config: "B1", caseId: "r/r#1", repeat: 1, attempt: 1, ok: true, findings: [], preExisting: [], droppedGrounding: [],
  other: [], outOfScope: [], calls: [], costUsd: 0, durationMs: 0, ...over,
});
const cliError = (result: string) => JSON.stringify({ type: "result", subtype: "success", is_error: true, result });

describe("failures during a run", () => {
  it("pauses on our own limits and sign-in, retries service errors twice, and never retries the rest", () => {
    const failed = (failure: string, attempt = 1) => ({ ok: false, failure, attempt });
    for (const text of ["You've hit your session limit", "Claude usage limit reached", "API Error: 429", "Invalid API key · Please run /login", "Credit balance is too low"])
      expect([text, afterAttempt(failed("cli-error"), [cliError(text)])]).toEqual([text, "pause"]);
    expect(afterAttempt(failed("auth-mismatch"), [])).toBe("pause");
    expect(afterAttempt(failed("spawn-error"), [])).toBe("pause");
    expect([1, 2, 3].map((n) => afterAttempt(failed("cli-error", n), [cliError("API Error: 529 Overloaded")]))).toEqual(["retry", "retry", "done"]);
    for (const f of ["timeout", "budget-exceeded", "token-budget", "structured-output-retries-exhausted", "schema-mismatch", "no-structured-output"])
      expect([f, afterAttempt(failed(f), [])]).toEqual([f, "done"]);
  });

  it("pauses when the limit hit only the grounding retry, but not because the model wrote about limits", () => {
    const good = (result: string) => JSON.stringify({ type: "result", subtype: "success", is_error: false, result });
    expect(afterAttempt(outcome(), [good("ok"), cliError("usage limit reached")])).toBe("pause");
    expect(afterAttempt(outcome(), [good("This code ignores a 429 rate limit")])).toBe("done");
  });

  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "mpr-run-"));
    return () => rm(dir, { recursive: true, force: true });
  });
  const t: Target = { id: "r/r#1", repo: "r/r", pr: 1, base: sha(1), head: sha(2) };
  const start = (review: Parameters<typeof runReviews>[0]["review"], settings: unknown = { a: 1 }) =>
    runReviews({ dir, targets: [t], repeats: 2, settings, review, log: () => {} });

  it("records nothing for a pause, then resumes without repeating finished reviews", async () => {
    const jobs: string[] = [];
    let limited = true;
    const review: Parameters<typeof runReviews>[0]["review"] = async ({ repeat, attempt }) => {
      jobs.push(`${repeat}.${attempt}`);
      if (repeat === 2 && limited) return { outcome: outcome({ repeat, attempt, ok: false, failure: "cli-error" }), raw: [cliError("usage limit reached")] };
      return { outcome: outcome({ repeat, attempt }), raw: [] };
    };
    await expect(start(review)).rejects.toThrow(Paused);
    expect(await readOutcomes(dir)).toHaveLength(1);
    expect((await readFile(join(dir, "pauses.jsonl"), "utf8")).trim().split("\n")).toHaveLength(1);
    limited = false;
    await start(review);
    expect(jobs).toEqual(["1.1", "2.1", "2.1"]);
    expect(await readOutcomes(dir)).toHaveLength(2);
    await expect(start(review, { a: 2 })).rejects.toThrow(/different settings/);
  });

  it("keeps every attempt, stops after two retries, and records missing code as not run", async () => {
    await start(async ({ repeat, attempt }) => (repeat === 1 ? { outcome: outcome({ repeat, attempt, ok: false, failure: "no-result" }), raw: [] } : null));
    expect((await readOutcomes(dir)).map((o) => [o.repeat, o.attempt, o.failure])).toEqual([[1, 1, "no-result"], [1, 2, "no-result"], [1, 3, "no-result"], [2, 1, NOT_RUN]]);
  });

  it("uses the Action's own defaults", async () => {
    const yml = await readFile(join(import.meta.dirname, "..", "action.yml"), "utf8");
    for (const [name, value] of Object.entries(ACTION_DEFAULTS)) {
      const block = yml.split(new RegExp(`^  ${name}:\\n`, "m"))[1]?.split(/^ {2}\w+:/m)[0];
      expect([name, block?.match(/default: "?([^"\n]+)"?/)?.[1]]).toEqual([name, String(value)]);
    }
  });
});

describe("with a throwaway git repository", () => {
  const BASE = "final class Model {\n  func old() {\n  }\n}\n";
  const HEAD = `final class Model {
  func first() {
    a.sink { value in
      self.x = value
    }
  }
  func second() {
    b.sink { value in
      self.y = value
    }
  }
}
`;
  let dir: string;
  let base: string;
  let head: string;
  let later: string;
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const commit = () => {
    git("add", "-A");
    git("-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", "commit", "-q", "--no-verify", "-m", "x");
    return git("rev-parse", "HEAD");
  };
  const rules = [...VERSION_1_RULES];
  const kase = (over: object = {}): FullCase =>
    ({ ...record({ base, head, file: "App/Model.swift", anchor_line: 3, line_start: 3, line_end: 5, ...over }), rule: RULE, repo: "made-up/app", fix: 9, ...over }) as FullCase;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "mpr-repo-"));
    git("init", "-q", "-b", "main");
    await mkdir(join(dir, "App"));
    await mkdir(join(dir, "AppTests"));
    await writeFile(join(dir, "App/Model.swift"), BASE);
    await writeFile(join(dir, "App/Other.swift"), "let a = 1\n");
    base = commit();
    await writeFile(join(dir, "App/Model.swift"), HEAD);
    await writeFile(join(dir, "App/é [x].swift"), "let added = 1\n");
    await writeFile(join(dir, "AppTests/ModelTests.swift"), "let t = 1\n");
    await writeFile(join(dir, "App/Big.swift"), `let big = "${"x".repeat(100_001)}"\n`);
    head = commit();
    await writeFile(join(dir, "App/Other.swift"), "let a = 2\n");
    later = commit();
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("reads the files the Action would, and stops on a git failure instead of calling it a deleted file", async () => {
    const s = await selectAt(dir, base, head, rules, 40);
    expect(s.files.map((f) => [f.path, f.base === null]).sort()).toEqual([["App/Model.swift", false], ["App/é [x].swift", true]]);
    expect(s.skipped.map((x) => x.path).sort()).toEqual(["App/Big.swift", "AppTests/ModelTests.swift"]);
    expect((await selectAt(dir, base, head, rules, 1)).overCap).toHaveLength(1);
    await expect(selectAt(dir, base, sha(0xabc), rules, 40)).rejects.toThrow();
    expect(await isAncestor(dir, base, head)).toBe(true);
    expect(await isAncestor(dir, head, base)).toBe(false);
    await expect(isAncestor(dir, sha(0xabc), head)).rejects.toThrow();
  });

  it("checks what code can about a traced case", async () => {
    expect(await caseProblems(dir, kase(), rules)).toEqual([]);
    expect(await caseProblems(dir, kase({ file: "App/Big.swift" }), rules)).toEqual([]); // Too large to review: a miss, not a bad case.
    const problem = async (over: object) => (await caseProblems(dir, kase(over), rules))[0];
    expect(await problem({ base: head, head: base })).toMatch(/not the merge base/);
    expect(await problem({ file: "App/Other.swift" })).toMatch(/not changed/);
    expect(await problem({ file: "AppTests/ModelTests.swift" })).toMatch(/never reviews/);
    expect(await problem({ rule: "RN-ASYNC-RACE" })).toMatch(/does not apply/);
    expect(await problem({ line_end: 99 })).toMatch(/past the end/);
    expect(await problem({ base: head, head: later })).toMatch(/not changed/);
  });

  it("scores with the frozen matching, counts failures and missing code as misses, and needs every match read", async () => {
    const { files } = await selectAt(dir, base, head, rules, 40);
    const a = kase({ bug: "first" });
    const b = kase({ bug: "second", anchor_line: 8, line_start: 8, line_end: 10, scope: "out_of_scope" });
    const gone = { ...kase({ bug: "gone", original_pr: 2 }), repo: "made-up/gone" };
    const loaded: Loaded[] = [
      { c: a, files, originalMergedAt: "2026-05-01T00:00:00Z" },
      { c: b, files, originalMergedAt: "2026-05-01T00:00:00Z" },
      { c: gone, files: [], originalMergedAt: "2026-08-01T00:00:00Z" },
    ];
    expect(targetsOf([a, b, gone]).map((t) => t.id)).toEqual(["made-up/app#1", "made-up/gone#2"]);
    expect(() => targetsOf([a, { ...b, head: sha(9) }])).toThrow(/different commits/);

    const finding = (line: number, over: object = {}) =>
      ({ rule_id: RULE, file: "App/Model.swift", line_start: line, line_end: line + 2, ...over }) as Outcome["findings"][number];
    const app = (repeat: number, over: Partial<Outcome>) => outcome({ caseId: "made-up/app#1", repeat, ...over });
    const outcomes = [
      // Two findings on one bug are one hit; a finding in the other closure, or for another rule, is not a hit on this one.
      app(1, { findings: [finding(3), finding(4), finding(8), finding(3, { rule_id: "IAP-TXN-LIFECYCLE" })] }),
      app(2, { findings: [finding(3)] }),
      app(3, { ok: false, failure: "timeout", findings: [finding(3)] }),
      ...[1, 2, 3].map((repeat) => outcome({ caseId: "made-up/gone#2", repeat, ok: false, failure: NOT_RUN })),
    ];
    const found = findMatches(loaded, outcomes);
    expect(found.map((m) => [m.case.split(":").at(-1), m.repeat])).toEqual([["first", 1], ["first", 1], ["first", 2], ["second", 1]]);
    expect(() => scoreRecall(loaded, outcomes, new Map(), "2026-07-01")).toThrow(/4 match\(es\) still need/);

    const explains = new Map(found.map((m) => [m.key, m.repeat === 1]));
    const r = scoreRecall(loaded, outcomes, explains, "2026-07-01").find((x) => x.rule === RULE)!;
    expect(r).toMatchObject({
      cases: 3, repos: 2, status: "counts only", hits: 3, explainedHits: 2, possible: 9, main: null, explained: null,
      inScope: { cases: 2, hits: 2, recall: null }, originalBeforeCutoff: 2, notRun: 1, failedReviews: 1, belowFloor: null,
    });
    expect(() => scoreRecall(loaded, outcomes.slice(1), explains, "2026-07-01")).toThrow(/not finished/);
    expect(() =>
      scoreRecall(loaded, [...outcomes.slice(0, 2), app(3, { ok: false, failure: "no-result" }), ...outcomes.slice(3)], explains, "2026-07-01"),
    ).toThrow(/not finished/);
  });

  it("publishes a percentage only with enough cases, and applies the 60% floor to all cases, in scope or not", async () => {
    const { files } = await selectAt(dir, base, head, rules, 40);
    const loaded: Loaded[] = range(0, 20).map((i) => ({
      c: { ...kase({ bug: `b${i}`, original_pr: i + 1, scope: i < 10 ? "in_scope" : "out_of_scope" }), repo: `made-up/app${i % 5}` },
      files, originalMergedAt: "2026-08-01T00:00:00Z",
    }));
    const hit = { rule_id: RULE, file: "App/Model.swift", line_start: 3, line_end: 5 } as Outcome["findings"][number];
    // Every in-scope bug is found and no other: 100% of the in-scope cases, but 50% overall.
    const outcomes = loaded.flatMap(({ c }, i) =>
      [1, 2, 3].map((repeat) => outcome({ caseId: `${c.repo}#${c.original_pr}`, repeat, findings: i < 10 ? [hit] : [] })),
    );
    const explains = new Map(findMatches(loaded, outcomes).map((m) => [m.key, true]));
    const results = scoreRecall(loaded, outcomes, explains, "2026-07-01");
    const r = results.find((x) => x.rule === RULE)!;
    expect(r.status).toBe("percentage");
    expect(r.main!.mean).toBe(0.5);
    expect(r.belowFloor).toBe(true);
    expect(r.inScope).toMatchObject({ cases: 10, hits: 30, status: "counts only", recall: null });
    expect(results.find((x) => x.rule === "IAP-TXN-LIFECYCLE")).toMatchObject({ cases: 0, status: "not measured", main: null });
  });
});
