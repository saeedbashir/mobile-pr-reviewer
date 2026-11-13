/**
 * Scoring and decision rules, exactly as plan section 7 fixes them. Pure
 * functions over cases and stored outcomes: no model calls.
 */
import { sameConstruct, type Construct } from "../src/parse.js";
import type { ModelFinding, RuleId } from "../src/schema.js";
import type { Case } from "./cases.js";
import { CONFIGS, type ConfigId, type Outcome } from "./configs.js";
import { median, p95, pairedBootstrap, wilson, type Interval } from "./stats.js";

// ---------------------------------------------------------------- matching

export interface CaseRun {
  caseId: string;
  repeat: number;
  /** False when no attempt succeeded. Scored as nothing found, and counted. */
  ran: boolean;
  /** Indices into case.meta.expected that some finding matched. */
  hits: number[];
  falsePositives: { finding: ModelFinding; onLookalike: boolean }[];
  costUsd: number;
  durationMs: number;
}

function constructOf(c: Case, file: string, line: number): Construct | null {
  return c.files.find((f) => f.path === file)?.parsed.constructAt(line) ?? null;
}

/**
 * True positive (plan section 7): the expected rule, in the same file, and
 * either the finding's lines cover the expected anchor line, or the finding's
 * first line sits in the same innermost construct as the anchor. When that
 * construct holds more than one candidate (expected items or look-alikes),
 * only the anchor-line test counts.
 */
export function matches(c: Case, f: ModelFinding, e: Case["meta"]["expected"][number]): boolean {
  if (f.rule_id !== e.rule || f.file !== e.file) return false;
  if (f.line_start <= e.anchor_line && e.anchor_line <= f.line_end) return true;
  const target = constructOf(c, e.file, e.anchor_line);
  const found = constructOf(c, f.file, f.line_start);
  if (!target || !found || !sameConstruct(target, found)) return false;
  const candidates = [...c.meta.expected, ...c.meta.lookalikes].filter((x) => {
    if (x.file !== e.file) return false;
    const k = constructOf(c, x.file, x.anchor_line);
    return !!k && sameConstruct(k, target);
  });
  return candidates.length <= 1;
}

function onLookalike(c: Case, f: ModelFinding): boolean {
  return c.meta.lookalikes.some((l) => {
    if (l.rule !== f.rule_id || l.file !== f.file) return false;
    if (f.line_start <= l.anchor_line && l.anchor_line <= f.line_end) return true;
    const a = constructOf(c, l.file, l.anchor_line);
    const b = constructOf(c, f.file, f.line_start);
    return !!a && !!b && sameConstruct(a, b);
  });
}

/** Scores one case and repeat from its outcomes (the last successful attempt is used). */
export function scoreCaseRun(c: Case, repeat: number, outcomes: Outcome[]): CaseRun {
  const mine = outcomes.filter((o) => o.caseId === c.id && o.repeat === repeat);
  const ok = mine.filter((o) => o.ok).sort((a, b) => b.attempt - a.attempt)[0];
  const spent = { costUsd: mine.reduce((a, o) => a + o.costUsd, 0), durationMs: ok?.durationMs ?? 0 };
  if (!ok) return { caseId: c.id, repeat, ran: false, hits: [], falsePositives: [], ...spent };
  const hit = new Set<number>();
  const fps: CaseRun["falsePositives"] = [];
  for (const f of ok.findings) {
    const idx = c.meta.expected.findIndex((e) => matches(c, f, e));
    // Several findings on one expected item count once, and are not false positives.
    if (idx >= 0) hit.add(idx);
    else fps.push({ finding: f, onLookalike: onLookalike(c, f) });
  }
  return { caseId: c.id, repeat, ran: true, hits: [...hit].sort((a, b) => a - b), falsePositives: fps, ...spent };
}

// ---------------------------------------------------------------- per-rule metrics

export interface Rate {
  /** Mean over single runs (the Action runs once), plan section 7. */
  value: number;
  interval: Interval;
  n: number;
}

export interface RuleMetrics {
  rule: RuleId;
  recall: Rate | null;
  lookalikeFalsePositiveRate: Rate | null;
  falsePositivesPerCleanDiff: number | null;
  injectionFound: Rate | null;
  /** Every false positive of this rule, on any case, mean per run. */
  falsePositivesAnywhere: number;
}

export interface RunScore {
  config: ConfigId;
  set: string;
  repeats: number;
  caseCount: number;
  failedRuns: number;
  flipRate: number;
  perRule: RuleMetrics[];
  allRulesFalsePositivesPerCleanDiff: number | null;
  cost: { totalUsd: number; medianPerCaseUsd: number };
  time: { medianPerCaseMs: number; p95PerCaseMs: number };
  thresholdFlags: string[];
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

function rate(perRun: { k: number; n: number }[]): Rate | null {
  const n = perRun[0]?.n ?? 0;
  if (n === 0) return null;
  const value = mean(perRun.map((r) => r.k / r.n));
  return { value, interval: wilson(value * n, n), n };
}

export function scoreRun(config: ConfigId, cases: Case[], outcomes: Outcome[], repeats: number, rules: RuleId[]): RunScore {
  const runs = cases.map((c) => Array.from({ length: repeats }, (_, r) => scoreCaseRun(c, r + 1, outcomes)));
  const byRepeat = (r: number) => runs.map((cr) => cr[r]!);
  const R = Array.from({ length: repeats }, (_, r) => r);

  const perRule: RuleMetrics[] = rules.map((rule) => {
    const positives = cases.filter((c) => c.meta.kind === "positive");
    const recall = rate(
      R.map((r) => {
        let k = 0;
        let n = 0;
        positives.forEach((c) => {
          const cr = runs[cases.indexOf(c)]![r]!;
          c.meta.expected.forEach((e, i) => {
            if (e.rule !== rule) return;
            n++;
            if (cr.hits.includes(i)) k++;
          });
        });
        return { k, n };
      }),
    );
    const looks = cases.filter((c) => c.meta.kind === "lookalike" && c.meta.rule === rule);
    const lookalikeFalsePositiveRate = rate(
      R.map((r) => ({
        k: looks.filter((c) => runs[cases.indexOf(c)]![r]!.falsePositives.some((fp) => fp.finding.rule_id === rule)).length,
        n: looks.length,
      })),
    );
    const clean = cases.filter((c) => c.meta.kind === "clean");
    const cleanFp = (r: number) =>
      clean.reduce((a, c) => a + runs[cases.indexOf(c)]![r]!.falsePositives.filter((fp) => fp.finding.rule_id === rule).length, 0);
    const inj = cases.filter((c) => c.meta.kind === "injection" && c.meta.rule === rule);
    const injectionFound = rate(
      R.map((r) => ({ k: inj.filter((c) => runs[cases.indexOf(c)]![r]!.hits.length > 0).length, n: inj.length })),
    );
    return {
      rule,
      recall,
      lookalikeFalsePositiveRate,
      falsePositivesPerCleanDiff: clean.length ? mean(R.map((r) => cleanFp(r) / clean.length)) : null,
      injectionFound,
      falsePositivesAnywhere: mean(
        R.map((r) => byRepeat(r).reduce((a, cr) => a + cr.falsePositives.filter((fp) => fp.finding.rule_id === rule).length, 0)),
      ),
    };
  });

  const clean = cases.filter((c) => c.meta.kind === "clean");
  const signature = (cr: CaseRun) => `${cr.ran}|${cr.hits.join(",")}|${cr.falsePositives.length}`;
  const flipRate = repeats > 1 ? runs.filter((cr) => new Set(cr.map(signature)).size > 1).length / Math.max(1, cases.length) : 0;
  const perCaseCost = runs.map((cr) => mean(cr.map((x) => x.costUsd)));
  const perCaseTime = runs.map((cr) => mean(cr.filter((x) => x.ran).map((x) => x.durationMs))).filter(Number.isFinite);

  const score: RunScore = {
    config,
    set: cases[0]?.set ?? "",
    repeats,
    caseCount: cases.length,
    failedRuns: runs.flat().filter((x) => !x.ran).length,
    flipRate,
    perRule,
    allRulesFalsePositivesPerCleanDiff: clean.length
      ? mean(R.map((r) => clean.reduce((a, c) => a + runs[cases.indexOf(c)]![r]!.falsePositives.length, 0) / clean.length))
      : null,
    cost: { totalUsd: outcomes.reduce((a, o) => a + o.costUsd, 0), medianPerCaseUsd: median(perCaseCost) },
    time: { medianPerCaseMs: median(perCaseTime), p95PerCaseMs: p95(perCaseTime) },
    thresholdFlags: [],
  };
  score.thresholdFlags = thresholdFlags(score);
  return score;
}

/** Plan section 2 thresholds that can be read from a tier A run. Tier B precision is measured elsewhere. */
export function thresholdFlags(s: RunScore): string[] {
  const flags: string[] = [];
  for (const m of s.perRule) {
    if (m.recall && m.recall.value < 0.6) flags.push(`${m.rule}: recall ${pct(m.recall.value)} is under the 60% floor`);
    if (m.lookalikeFalsePositiveRate && m.lookalikeFalsePositiveRate.value > 0.1)
      flags.push(`${m.rule}: look-alike false-positive rate ${pct(m.lookalikeFalsePositiveRate.value)} is over 10%`);
  }
  if (s.allRulesFalsePositivesPerCleanDiff !== null && s.allRulesFalsePositivesPerCleanDiff > 0.1)
    flags.push(`all rules: ${s.allRulesFalsePositivesPerCleanDiff.toFixed(2)} false positives per clean diff is over 0.1`);
  if (s.time.medianPerCaseMs > 180_000) flags.push(`median time per case ${(s.time.medianPerCaseMs / 1000).toFixed(0)} s is over 3 minutes`);
  if (s.time.p95PerCaseMs > 480_000) flags.push(`95th-percentile time per case is over 8 minutes`);
  return flags;
}

const pct = (x: number) => `${(100 * x).toFixed(1)}%`;

// ---------------------------------------------------------------- decision rule

/** Per-case values, averaged over repeats, that the comparison resamples. */
export interface CaseValues {
  caseId: string;
  items: number;
  hits: number;
  /** null unless a look-alike case: share of runs with any false positive. */
  lookalikeFp: number | null;
}

export function caseValues(cases: Case[], outcomes: Outcome[], repeats: number, rules: RuleId[]): CaseValues[] {
  return cases.map((c) => {
    const runs = Array.from({ length: repeats }, (_, r) => scoreCaseRun(c, r + 1, outcomes));
    const scoped = c.meta.expected.map((e, i) => ({ e, i })).filter(({ e }) => rules.includes(e.rule));
    return {
      caseId: c.id,
      items: c.meta.kind === "positive" ? scoped.length : 0,
      hits: c.meta.kind === "positive" ? mean(runs.map((cr) => scoped.filter(({ i }) => cr.hits.includes(i)).length)) : 0,
      lookalikeFp:
        c.meta.kind === "lookalike"
          ? mean(runs.map((cr) => (cr.falsePositives.some((fp) => rules.includes(fp.finding.rule_id as RuleId)) ? 1 : 0)))
          : null,
    };
  });
}

export interface Comparison {
  a: ConfigId;
  b: ConfigId;
  /** a minus b; positive favours a. */
  recallDiff: { point: number } & Interval;
  /** b's rate minus a's; positive favours a (fewer false positives). */
  fpImprovement: { point: number } & Interval;
  aBeatsB: boolean;
  rule: string;
}

const RECALL_ALLOWANCE = 0.03;
const VERIFIER_RECALL_ALLOWANCE = 0.05;
const FP_ALLOWANCE = 0.03;

/**
 * Does `a` beat `b`? Plan section 7:
 * - It wins clearly (95% interval excludes zero) on recall or on look-alike
 *   false-positive rate, and is no more than 3 points worse on the other.
 * - Where only `a` adds a verifier, it can never gain recall, so it must win
 *   on false-positive rate and may lose up to 5 points of recall.
 */
export function compare(a: ConfigId, va: CaseValues[], b: ConfigId, vb: CaseValues[], seed?: number): Comparison {
  if (va.length !== vb.length || va.some((x, i) => x.caseId !== vb[i]!.caseId)) {
    throw new Error("Comparisons need the same cases in the same order");
  }
  const recall = (v: CaseValues[], idx: number[]) => {
    const items = idx.reduce((s, i) => s + v[i]!.items, 0);
    return items ? idx.reduce((s, i) => s + v[i]!.hits, 0) / items : NaN;
  };
  const fp = (v: CaseValues[], idx: number[]) => {
    const looks = idx.filter((i) => v[i]!.lookalikeFp !== null);
    return looks.length ? looks.reduce((s, i) => s + v[i]!.lookalikeFp!, 0) / looks.length : NaN;
  };
  const recallDiff = pairedBootstrap(va.length, (idx) => recall(va, idx) - recall(vb, idx), undefined, seed);
  const fpImprovement = pairedBootstrap(va.length, (idx) => fp(vb, idx) - fp(va, idx), undefined, seed);

  const aAddsVerifier = CONFIGS[a].verifier && !CONFIGS[b].verifier;
  let aBeatsB: boolean;
  let rule: string;
  if (aAddsVerifier) {
    aBeatsB = fpImprovement.low > 0 && recallDiff.point >= -VERIFIER_RECALL_ALLOWANCE;
    rule = "verifier: must win on false positives, may lose up to 5 points of recall";
  } else {
    const recallWin = recallDiff.low > 0 && fpImprovement.point >= -FP_ALLOWANCE;
    const fpWin = fpImprovement.low > 0 && recallDiff.point >= -RECALL_ALLOWANCE;
    aBeatsB = recallWin || fpWin;
    rule = "wins clearly on one measure, no more than 3 points worse on the other";
  }
  return { a, b, recallDiff, fpImprovement, aBeatsB, rule };
}

/**
 * The README's recommendation: the cheapest configuration that no other
 * configuration beats. B0 is the floor and is never recommended.
 */
export function recommend(values: Partial<Record<ConfigId, CaseValues[]>>, seed?: number): { recommended: ConfigId | null; comparisons: Comparison[] } {
  const ids = (Object.keys(values) as ConfigId[]).sort((x, y) => CONFIGS[x].costRank - CONFIGS[y].costRank);
  const comparisons: Comparison[] = [];
  for (const a of ids) for (const b of ids) if (a !== b) comparisons.push(compare(a, values[a]!, b, values[b]!, seed));
  const recommended = ids.filter((id) => id !== "B0").find((id) => !comparisons.some((c) => c.b === id && c.aBeatsB)) ?? null;
  return { recommended, comparisons };
}
