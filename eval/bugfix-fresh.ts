/**
 * The false-alarm test on new pull requests (protocol section 7). Pure
 * functions: no network, no git, no model calls.
 */
import { z } from "zod";
import { VERSION_1_RULES } from "../src/rules.js";
import type { ModelFinding, RuleId } from "../src/schema.js";
import { FRESH_PRS, inHashOrder, listHash, repoBootstrap } from "./bugfix.js";
import type { Outcome } from "./configs.js";
import { wilson, type Interval } from "./stats.js";

export const FRESH_WAIT_MS = 28 * 86_400_000;
export const MIN_FINDINGS = 20;

/** Merged after the freeze, and no more than four weeks after it, to the second. */
export function inFreshWindow(mergedAt: string, frozenAt: string): boolean {
  const t = Date.parse(mergedAt);
  const from = Date.parse(frozenAt);
  return t > from && t <= from + FRESH_WAIT_MS;
}

/**
 * The same choice as pickFresh on the eligible pull requests alone, but it
 * checks eligibility only as far as needed, because each check reads git.
 */
export async function pickEligible<T extends { repo: string; number: number }, R>(
  prs: T[],
  check: (pr: T) => Promise<R | null>,
  limit = FRESH_PRS,
): Promise<R[]> {
  const byRepo = new Map<string, T[]>();
  for (const pr of inHashOrder(prs, (p) => `${p.repo}#${p.number}`)) byRepo.set(pr.repo, [...(byRepo.get(pr.repo) ?? []), pr]);
  let queues = [...byRepo.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, q]) => q);
  const out: R[] = [];
  while (out.length < limit && queues.length) {
    for (const q of queues) {
      while (q.length && out.length < limit) {
        const ok = await check(q.shift()!);
        if (ok !== null) {
          out.push(ok);
          break;
        }
      }
    }
    queues = queues.filter((q) => q.length);
  }
  return out;
}

/** One problem, however many pull requests it was reported on. */
export interface Distinct {
  /** Hash of the repository, rule, file and quoted code, so published labels hold no source code. */
  key: string;
  rule: RuleId;
  repo: string;
  /** The first pull request, in list order, that it was reported on. */
  target: string;
  alsoIn: string[];
  finding: ModelFinding;
}

/** Distinct findings in hash order, so similar ones are not labelled side by side. */
export function distinctFindings(targets: { id: string; repo: string }[], outcomes: Outcome[]): Distinct[] {
  const found = new Map<string, Distinct>();
  for (const t of targets) {
    for (const o of outcomes.filter((x) => x.caseId === t.id && x.ok)) {
      for (const finding of o.findings) {
        if (finding.rule_id === "other") continue;
        const key = listHash({
          repo: t.repo.toLowerCase(),
          rule: finding.rule_id,
          file: finding.file,
          evidence: finding.evidence.replace(/\s+/g, " ").trim(),
        });
        const same = found.get(key);
        if (!same) found.set(key, { key, rule: finding.rule_id, repo: t.repo, target: t.id, alsoIn: [], finding });
        else if (same.target !== t.id && !same.alsoIn.includes(t.id)) same.alsoIn.push(t.id);
      }
    }
  }
  return inHashOrder([...found.values()], (d) => d.key);
}

export const LABELS = ["true", "plausible", "false"] as const;
export type LabelValue = (typeof LABELS)[number];
const Key = z.string().regex(/^[0-9a-f]{64}$/);

/** Added once for each person and finding, and never changed. */
export const Label = z.strictObject({
  key: Key,
  labeller: z.enum(["owner", "second"]),
  label: z.enum(LABELS),
  note: z.string().optional(),
  at: z.string().min(1),
});
export type Label = z.infer<typeof Label>;

/** A correction to one of the owner's labels. The original label stays, and both results are published. */
export const Erratum = z.strictObject({ key: Key, label: z.enum(LABELS), reason: z.string().min(1), at: z.string().min(1) });
export type Erratum = z.infer<typeof Erratum>;

/** The second labeller's share: at least 20%, chosen by hash. */
export const secondSample = (all: Distinct[]): Distinct[] => inHashOrder(all, (d) => `second:${d.key}`).slice(0, Math.ceil(all.length / 5));

/** What a labeller still has to do. It looks only at their own labels. */
export function unlabelled(all: Distinct[], labels: Label[], labeller: Label["labeller"]): Distinct[] {
  const done = new Set(labels.filter((l) => l.labeller === labeller).map((l) => l.key));
  return (labeller === "owner" ? all : secondSample(all)).filter((d) => !done.has(d.key));
}

/** Labels that do not belong, or that someone gave twice. Either would change the score silently. */
export function labelProblems(all: Distinct[], labels: Label[], errata: Erratum[]): string[] {
  const known = new Set(all.map((d) => d.key));
  const sample = new Set(secondSample(all).map((d) => d.key));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of labels) {
    if (!known.has(l.key)) out.push(`${l.key}: labelled, but not a finding from this run`);
    else if (l.labeller === "second" && !sample.has(l.key)) out.push(`${l.key}: not in the second labeller's sample`);
    const id = `${l.labeller}:${l.key}`;
    if (seen.has(id)) out.push(`${l.key}: labelled twice by ${l.labeller}; a change goes in the errata`);
    seen.add(id);
  }
  for (const e of errata) if (!seen.has(`owner:${e.key}`)) out.push(`${e.key}: has an erratum, but no label from the owner`);
  return out;
}

export interface Precision extends Interval {
  value: number;
  /** "wilson" only when the bootstrap has no width. It ignores that findings in one repository are related. */
  method: "repository bootstrap" | "wilson";
}

export type Validation = "meets target" | "below target" | "removed" | "not yet validated on real code";

export interface RulePrecision {
  rule: RuleId;
  distinct: number;
  true: number;
  plausible: number;
  false: number;
  repos: number;
  /** Null under 20 findings. Plausible counts as false. */
  precision: Precision | null;
  status: Validation;
}

function precisionOf(rule: RuleId, rows: { repo: string; label: LabelValue }[]): RulePrecision {
  const count = (l: LabelValue) => rows.filter((r) => r.label === l).length;
  const t = count("true");
  const n = rows.length;
  let precision: Precision | null = null;
  let status: Validation = "not yet validated on real code";
  if (n >= MIN_FINDINGS) {
    const b = repoBootstrap(rows.map((r) => ({ repo: r.repo, value: r.label === "true" ? 1 : 0 })));
    precision = b.low === b.high ? { value: t / n, ...wilson(t, n), method: "wilson" } : { value: t / n, low: b.low, high: b.high, method: "repository bootstrap" };
    // Whole numbers, so exactly 80% and exactly 70% land on the right side.
    status = t * 10 >= n * 8 ? "meets target" : t * 10 >= n * 7 ? "below target" : "removed";
  }
  const repos = new Set(rows.map((r) => r.repo.toLowerCase())).size;
  return { rule, distinct: n, true: t, plausible: count("plausible"), false: count("false"), repos, precision, status };
}

export interface Agreement {
  compared: number;
  agreed: number;
  /** Cohen's kappa over the three labels. Null when chance alone would give full agreement. */
  kappa: number | null;
}

export function agreement(labels: Label[]): Agreement | null {
  const owner = new Map(labels.filter((l) => l.labeller === "owner").map((l) => [l.key, l.label]));
  const pairs = labels.filter((l) => l.labeller === "second" && owner.has(l.key)).map((l) => [owner.get(l.key)!, l.label] as const);
  if (!pairs.length) return null;
  const n = pairs.length;
  const agreed = pairs.filter(([a, b]) => a === b).length;
  const byChance = LABELS.reduce((s, l) => s + (pairs.filter(([a]) => a === l).length / n) * (pairs.filter(([, b]) => b === l).length / n), 0);
  return { compared: n, agreed, kappa: byChance === 1 ? null : (agreed / n - byChance) / (1 - byChance) };
}

export interface FreshResult {
  selected: number;
  /** Finished reviews. Failed ones are not counted as clean. */
  reviewed: number;
  /** Every finding reported, and the distinct ones, each also per 100 finished reviews. */
  reported: number;
  distinct: number;
  reportedPer100: number | null;
  distinctPer100: number | null;
  labelled: RulePrecision[];
  /** Null when there are no errata. */
  withErrata: RulePrecision[] | null;
  /** Null when there was no second labeller. */
  agreement: Agreement | null;
}

/** Refuses until the owner has labelled everything, and a second labeller, if there is one, has finished their sample. */
export function scoreFresh(targets: { id: string; repo: string }[], outcomes: Outcome[], labels: Label[], errata: Erratum[]): FreshResult {
  const all = distinctFindings(targets, outcomes);
  const problems = labelProblems(all, labels, errata);
  if (problems.length) throw new Error(problems.join("\n"));
  const left = unlabelled(all, labels, "owner").length;
  if (left) throw new Error(`the owner still has ${left} finding(s) to label`);
  if (labels.some((l) => l.labeller === "second")) {
    const second = unlabelled(all, labels, "second").length;
    if (second) throw new Error(`the second labeller still has ${second} finding(s) to label`);
  }
  const original = new Map(labels.filter((l) => l.labeller === "owner").map((l) => [l.key, l.label]));
  const corrected = new Map(original);
  for (const e of errata) corrected.set(e.key, e.label);
  const score = (by: Map<string, LabelValue>) =>
    VERSION_1_RULES.map((rule) => precisionOf(rule, all.filter((d) => d.rule === rule).map((d) => ({ repo: d.repo, label: by.get(d.key)! }))));
  const ok = outcomes.filter((o) => o.ok && targets.some((t) => t.id === o.caseId));
  const reported = ok.reduce((n, o) => n + o.findings.filter((f) => f.rule_id !== "other").length, 0);
  const per100 = (n: number) => (ok.length ? (100 * n) / ok.length : null);
  return {
    selected: targets.length,
    reviewed: ok.length,
    reported,
    distinct: all.length,
    reportedPer100: per100(reported),
    distinctPer100: per100(all.length),
    labelled: score(original),
    withErrata: errata.length ? score(corrected) : null,
    agreement: agreement(labels),
  };
}
