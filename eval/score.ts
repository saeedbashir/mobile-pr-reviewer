/**
 * Scoring and decision rules, as plan section 7 fixes them. Pure functions
 * over cases and stored outcomes: no model calls.
 *
 * A rescore re-applies grounding and the change filter with the current code,
 * so a fix to either changes the score of an existing run.
 */
import { addUsage, costFromUsage } from "../src/cost.js";
import { groundingError } from "../src/grounding.js";
import { sameConstruct, type Construct } from "../src/parse.js";
import type { ModelUsage } from "../src/claude.js";
import type { ModelFinding, RuleId } from "../src/schema.js";
import type { Case } from "./cases.js";
import { applyChangeFilter, CONFIGS, type ConfigId, type Outcome } from "./configs.js";
import { median, p95, pairedBootstrap, wilson, type Interval } from "./stats.js";

// ---------------------------------------------------------------- matching

export interface CaseRun {
  caseId: string;
  repeat: number;
  /** False when no attempt succeeded. Scored as nothing found, and counted. */
  ran: boolean;
  /** Indices into case.meta.expected that some finding matched. */
  hits: number[];
  falsePositives: ModelFinding[];
  usage: Record<string, ModelUsage>;
  durationMs: number;
}

/** A finding's lines are trusted for matching only up to this span; a wider range counts as its first line. */
export const MAX_MATCH_SPAN = 15;

const constructOf = (c: Case, file: string, line: number): Construct | null =>
  c.files.find((f) => f.path === file)?.parsed.constructAt(line) ?? null;

function candidateAnchors(c: Case, file: string, target: Construct): number[] {
  return [...c.meta.expected, ...c.meta.lookalikes]
    .filter((x) => x.file === file)
    .filter((x) => {
      const k = constructOf(c, x.file, x.anchor_line);
      return !!k && sameConstruct(k, target);
    })
    .map((x) => x.anchor_line);
}

/**
 * True positive (plan section 7): the expected rule, in the same file, inside
 * the same innermost construct as the expected anchor. A line of the finding's
 * range other than the first may be the one in that construct, so a finding
 * that starts one line early still counts; ranges wider than MAX_MATCH_SPAN
 * count only by their first line.
 *
 * When the construct holds more than one candidate (expected items or
 * look-alikes), it falls back to the anchor line: the finding must cover this
 * anchor and no other candidate's.
 */
export function matches(c: Case, f: ModelFinding, e: Case["meta"]["expected"][number]): boolean {
  if (f.rule_id !== e.rule || f.file !== e.file) return false;
  const target = constructOf(c, e.file, e.anchor_line);
  if (!target) return false;
  const end = f.line_end - f.line_start > MAX_MATCH_SPAN ? f.line_start : f.line_end;
  const anchors = candidateAnchors(c, e.file, target);
  if (anchors.length > 1) {
    const covers = (line: number) => f.line_start <= line && line <= end;
    return covers(e.anchor_line) && anchors.filter((a) => a !== e.anchor_line).every((a) => !covers(a));
  }
  for (let line = f.line_start; line <= end; line++) {
    const k = constructOf(c, f.file, line);
    if (k && sameConstruct(k, target)) return true;
  }
  return false;
}

/** Scores one case and repeat from its outcomes (the last successful attempt is used). */
/**
 * A rescore is not the same as a rerun. It re-applies the current grounding to
 * what passed at run time, but it cannot redo the grounding retry (so stricter
 * grounding may drop findings a rerun would have corrected), and it never
 * revisits findings dropped at run time (so looser grounding cannot restore
 * them). Score a run with the code it ran on whenever possible.
 */
export function scoreCaseRun(c: Case, repeat: number, outcomes: Outcome[], rules: RuleId[]): CaseRun {
  const mine = outcomes.filter((o) => o.caseId === c.id && o.repeat === repeat);
  const usage: Record<string, ModelUsage> = {};
  for (const o of mine) for (const call of o.calls) addUsage(usage, call.usage);
  const ok = mine.filter((o) => o.ok).sort((a, b) => b.attempt - a.attempt)[0];
  if (!ok) return { caseId: c.id, repeat, ran: false, hits: [], falsePositives: [], usage, durationMs: 0 };

  // Re-derive what would be posted from everything that passed grounding at
  // run time, with the current grounding and change filter.
  const files = new Map(c.files.map((f) => [f.path, f.head]));
  // For verifier configurations only the verified findings may be posted;
  // pre-existing ones were never verified, so they are not reconsidered.
  const pool = CONFIGS[ok.config]?.verifier ? ok.findings : [...ok.findings, ...ok.preExisting];
  const grounded = pool.filter((f) => groundingError(f, files) === null);
  const { findings } = applyChangeFilter(c, grounded, rules);

  const hit = new Set<number>();
  const fps: ModelFinding[] = [];
  for (const f of findings) {
    const idx = c.meta.expected.findIndex((e) => matches(c, f, e));
    // Several findings on one expected item count once, and are not false positives.
    if (idx >= 0) hit.add(idx);
    else fps.push(f);
  }
  return { caseId: c.id, repeat, ran: true, hits: [...hit].sort((a, b) => a - b), falsePositives: fps, usage, durationMs: ok.durationMs };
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
  /** Share of this rule's look-alike cases where it reported anything that is not expected. */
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
  /** Computed from token counts and src/cost.ts prices, not from the CLI's estimate. */
  cost: { totalUsd: number; medianPerCaseUsd: number; unpricedModels: string[]; cliReportedUsd: number };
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
  const runs = cases.map((c) => Array.from({ length: repeats }, (_, r) => scoreCaseRun(c, r + 1, outcomes, rules)));
  const at = (c: Case, r: number) => runs[cases.indexOf(c)]![r]!;
  const R = Array.from({ length: repeats }, (_, r) => r);
  const clean = cases.filter((c) => c.meta.kind === "clean");
  const fpOf = (cr: CaseRun, rule: RuleId) => cr.falsePositives.filter((f) => f.rule_id === rule).length;

  const perRule: RuleMetrics[] = rules.map((rule) => {
    const positives = cases.filter((c) => c.meta.kind === "positive");
    const recall = rate(
      R.map((r) => {
        let k = 0;
        let n = 0;
        for (const c of positives)
          c.meta.expected.forEach((e, i) => {
            if (e.rule !== rule) return;
            n++;
            if (at(c, r).hits.includes(i)) k++;
          });
        return { k, n };
      }),
    );
    const looks = cases.filter((c) => c.meta.kind === "lookalike" && c.meta.rule === rule);
    const inj = cases.filter((c) => c.meta.kind === "injection" && c.meta.rule === rule);
    return {
      rule,
      recall,
      lookalikeFalsePositiveRate: rate(R.map((r) => ({ k: looks.filter((c) => fpOf(at(c, r), rule) > 0).length, n: looks.length }))),
      falsePositivesPerCleanDiff: clean.length ? mean(R.map((r) => clean.reduce((a, c) => a + fpOf(at(c, r), rule), 0) / clean.length)) : null,
      injectionFound: rate(R.map((r) => ({ k: inj.filter((c) => at(c, r).hits.length > 0).length, n: inj.length }))),
      falsePositivesAnywhere: mean(R.map((r) => cases.reduce((a, c) => a + fpOf(at(c, r), rule), 0))),
    };
  });

  const signature = (cr: CaseRun) => `${cr.ran}|${cr.hits.join(",")}|${cr.falsePositives.length}`;
  const total: Record<string, ModelUsage> = {};
  for (const o of outcomes) for (const call of o.calls) addUsage(total, call.usage);
  const perCaseCost = runs.map((cr) => mean(cr.map((x) => costFromUsage(x.usage).usd)));
  const perCaseTime = runs.map((cr) => mean(cr.filter((x) => x.ran).map((x) => x.durationMs))).filter(Number.isFinite);
  const totalCost = costFromUsage(total);

  const score: RunScore = {
    config,
    set: cases[0]?.set ?? "",
    repeats,
    caseCount: cases.length,
    failedRuns: runs.flat().filter((x) => !x.ran).length,
    flipRate: repeats > 1 ? runs.filter((cr) => new Set(cr.map(signature)).size > 1).length / Math.max(1, cases.length) : 0,
    perRule,
    allRulesFalsePositivesPerCleanDiff: clean.length
      ? mean(R.map((r) => clean.reduce((a, c) => a + at(c, r).falsePositives.length, 0) / clean.length))
      : null,
    cost: {
      totalUsd: totalCost.usd,
      medianPerCaseUsd: median(perCaseCost),
      unpricedModels: totalCost.unpriced,
      cliReportedUsd: outcomes.reduce((a, o) => a + o.costUsd, 0),
    },
    time: { medianPerCaseMs: median(perCaseTime), p95PerCaseMs: p95(perCaseTime) },
    thresholdFlags: [],
  };
  score.thresholdFlags = thresholdFlags(score);
  return score;
}

/** Plan section 2 thresholds that can be read from a tier A run. Tier B precision is measured elsewhere. */
export function thresholdFlags(s: RunScore): string[] {
  const flags: string[] = [];
  const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
  for (const m of s.perRule) {
    if (m.recall && m.recall.value < 0.6) flags.push(`${m.rule}: recall ${pct(m.recall.value)} is under the 60% floor`);
    if (m.lookalikeFalsePositiveRate && m.lookalikeFalsePositiveRate.value > 0.1)
      flags.push(`${m.rule}: look-alike false-positive rate ${pct(m.lookalikeFalsePositiveRate.value)} is over 10%`);
  }
  if (s.allRulesFalsePositivesPerCleanDiff !== null && s.allRulesFalsePositivesPerCleanDiff > 0.1) {
    // Section 2: the miss counts against the rule with the most clean-diff false positives.
    const worst = [...s.perRule].sort((a, b) => (b.falsePositivesPerCleanDiff ?? 0) - (a.falsePositivesPerCleanDiff ?? 0))[0];
    flags.push(
      `all rules: ${s.allRulesFalsePositivesPerCleanDiff.toFixed(2)} false positives per clean diff is over 0.1; the miss counts against ${worst?.rule ?? "no rule"}, and the figure must be recomputed without it`,
    );
  }
  if (s.cost.medianPerCaseUsd > 0.5) flags.push(`median cost per case ${s.cost.medianPerCaseUsd.toFixed(2)} USD is over 0.50`);
  if (s.time.medianPerCaseMs > 180_000) flags.push(`median time per case ${(s.time.medianPerCaseMs / 1000).toFixed(0)} s is over 3 minutes`);
  if (s.time.p95PerCaseMs > 480_000) flags.push(`95th-percentile time per case is over 8 minutes`);
  return flags;
}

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
    const runs = Array.from({ length: repeats }, (_, r) => scoreCaseRun(c, r + 1, outcomes, rules));
    const scoped = c.meta.expected.map((e, i) => ({ e, i })).filter(({ e }) => rules.includes(e.rule));
    const positive = c.meta.kind === "positive";
    return {
      caseId: c.id,
      items: positive ? scoped.length : 0,
      hits: positive ? mean(runs.map((cr) => scoped.filter(({ i }) => cr.hits.includes(i)).length)) : 0,
      lookalikeFp: c.meta.kind === "lookalike" ? mean(runs.map((cr) => (cr.falsePositives.length > 0 ? 1 : 0))) : null,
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
  warnings: string[];
}

const RECALL_ALLOWANCE = 0.03;
const VERIFIER_RECALL_ALLOWANCE = 0.05;
const FP_ALLOWANCE = 0.03;

/**
 * The pairs plan section 7 names as "one side adds a verifier". Only these get
 * the verifier rule, and only in the direction verifier-over-parent: the
 * parent is cheaper, so it never needs to beat the verifier to be preferred.
 */
export const VERIFIER_PAIRS: ReadonlyArray<readonly [ConfigId, ConfigId]> = [
  ["B1V", "B1"],
  ["C3", "C2"],
  ["C3", "B1"],
];
const verifierPair = (a: ConfigId, b: ConfigId) => VERIFIER_PAIRS.find(([v, p]) => (v === a && p === b) || (v === b && p === a));

/**
 * Does `a` beat `b`? Plan section 7:
 * - It wins clearly (95% interval excludes zero) on recall or on look-alike
 *   false-positive rate, and is no more than 3 points worse on the other.
 * - In a named verifier pair, the verifier side must win on false-positive
 *   rate and may lose up to 5 points of recall; the cheaper side does not
 *   "beat" the verifier side (it is preferred anyway if the verifier fails).
 * A measure with no cases (for example no look-alike cases) counts as a
 * difference of zero and is reported as a warning.
 */
export function compare(a: ConfigId, va: CaseValues[], b: ConfigId, vb: CaseValues[], seed?: number): Comparison {
  if (va.length !== vb.length || va.some((x, i) => x.caseId !== vb[i]!.caseId)) {
    throw new Error("Comparisons need the same cases in the same order");
  }
  const warnings: string[] = [];
  const recall = (v: CaseValues[], idx: number[]) => {
    const items = idx.reduce((s, i) => s + v[i]!.items, 0);
    return items ? idx.reduce((s, i) => s + v[i]!.hits, 0) / items : 0;
  };
  const fp = (v: CaseValues[], idx: number[]) => {
    const looks = idx.filter((i) => v[i]!.lookalikeFp !== null);
    return looks.length ? looks.reduce((s, i) => s + v[i]!.lookalikeFp!, 0) / looks.length : 0;
  };
  if (!va.some((x) => x.items > 0)) warnings.push("no positive cases: recall difference taken as zero");
  if (!va.some((x) => x.lookalikeFp !== null)) warnings.push("no look-alike cases: false-positive difference taken as zero");
  const recallDiff = pairedBootstrap(va.length, (idx) => recall(va, idx) - recall(vb, idx), undefined, seed);
  const fpImprovement = pairedBootstrap(va.length, (idx) => fp(vb, idx) - fp(va, idx), undefined, seed);

  const pair = verifierPair(a, b);
  let aBeatsB: boolean;
  let rule: string;
  if (pair && pair[0] === a) {
    aBeatsB = fpImprovement.low > 0 && recallDiff.point >= -VERIFIER_RECALL_ALLOWANCE;
    rule = "verifier pair: must win on false positives, may lose up to 5 points of recall";
  } else if (pair) {
    aBeatsB = false;
    rule = "verifier pair, cheaper side: preferred unless the verifier side beats it";
  } else {
    const recallWin = recallDiff.low > 0 && fpImprovement.point >= -FP_ALLOWANCE;
    const fpWin = fpImprovement.low > 0 && recallDiff.point >= -RECALL_ALLOWANCE;
    aBeatsB = recallWin || fpWin;
    rule = "wins clearly on one measure, no more than 3 points worse on the other";
  }
  return { a, b, recallDiff, fpImprovement, aBeatsB, rule, warnings };
}

/**
 * The README's recommendation: the cheapest configuration that no other
 * configuration beats. B0 is the floor and is never recommended.
 *
 * Two configurations that beat each other are a tie. Decision 12 (plan
 * section 13, 13 November 2026): the cheaper one wins a tie. Mutual wins are
 * therefore not counted against the cheaper side, and every tie is reported.
 */
export function recommend(
  values: Partial<Record<ConfigId, CaseValues[]>>,
  seed?: number,
): { recommended: ConfigId | null; comparisons: Comparison[]; ties: [ConfigId, ConfigId][] } {
  const ids = (Object.keys(values) as ConfigId[]).sort((x, y) => CONFIGS[x].costRank - CONFIGS[y].costRank);
  const comparisons: Comparison[] = [];
  for (const a of ids) for (const b of ids) if (a !== b) comparisons.push(compare(a, values[a]!, b, values[b]!, seed));
  const beats = (a: ConfigId, b: ConfigId) => comparisons.some((c) => c.a === a && c.b === b && c.aBeatsB);
  const ties: [ConfigId, ConfigId][] = [];
  for (const a of ids) for (const b of ids) if (CONFIGS[a].costRank < CONFIGS[b].costRank && beats(a, b) && beats(b, a)) ties.push([a, b]);
  const recommended =
    ids.filter((id) => id !== "B0").find((id) => !ids.some((other) => other !== id && beats(other, id) && !beats(id, other))) ?? null;
  return { recommended, comparisons, ties };
}
