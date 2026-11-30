/**
 * Screening records and the owner's check for the bug-fix test (protocol
 * sections 3 to 5). Pure functions: no network, no git, no model calls.
 */
import { z } from "zod";
import { VERSION_1_RULES } from "../src/rules.js";
import type { RuleId } from "../src/schema.js";
import { CASES_PER_RULE, listHash, ownerSample, takeCases, tooManyWrong, type BugCase } from "./bugfix.js";

const Sha = z.string().regex(/^[0-9a-f]{40}$/, "must be a full commit hash");
const Line = z.number().int().positive();
const Link = z.string().regex(/^https:\/\/github\.com\//, "must be a github.com link");

const CaseRecord = z
  .strictObject({
    /** Names the original bug. Every fix of the same bug in a repository uses the same name. */
    bug: z.string().min(1),
    original_pr: z.number().int().positive(),
    /** The commit where the bug first exists. It must belong to exactly one merged pull request. */
    introduced_by: Sha,
    /** The original pull request's merge base and final head. */
    base: Sha,
    head: Sha,
    file: z.string().min(1),
    anchor_line: Line,
    line_start: Line,
    line_end: Line,
    /** Against the frozen rule text. Out-of-scope bugs still count in the main result. */
    scope: z.enum(["in_scope", "out_of_scope"]),
    /** Why the bug is absent at `base` and present at `head`. Described, never quoted. */
    absent_then_present: z.string().min(1),
  })
  .refine((c) => c.line_start <= c.anchor_line && c.anchor_line <= c.line_end, "anchor_line must be inside line_start..line_end");

export const Decision = z
  .strictObject({
    repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
    number: z.number().int().positive(),
    decision: z.enum(["accepted", "rejected"]),
    /** For example "not traceable". Described in words, with no source code. */
    reason: z.string().min(1),
    /** Where the developers describe the bug. */
    evidence: z.array(Link),
    screener: z.string().min(1),
    /** Set when a rejected candidate was screened again because the owner's sample had too many mistakes. */
    rescreened: z.boolean().optional(),
    cases: z.array(CaseRecord),
  })
  .superRefine((d, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message: `${d.repo}#${d.number}: ${message}` });
    if (d.decision === "accepted" && !d.cases.length) fail("accepted, but has no case");
    if (d.decision === "accepted" && !d.evidence.length) fail("accepted, but links no developer description");
    if (d.decision === "rejected" && d.cases.length) fail("rejected, but has a case");
    if (new Set(d.cases.map((c) => c.bug)).size !== d.cases.length) fail("two cases name the same bug");
  });
export type Decision = z.infer<typeof Decision>;

export interface Candidate {
  repo: string;
  number: number;
  bot: boolean;
}
export type FullCase = BugCase & z.infer<typeof CaseRecord>;

export const caseId = (c: BugCase) => `${c.rule}:${c.repo}#${c.fix}:${c.bug}`;
export const decisionId = (rule: RuleId, d: { repo: string; number: number }) => `${rule}:${d.repo}#${d.number}`;

/** The final cases for a rule, after the caps. */
export const casesOf = (rule: RuleId, decisions: Decision[]): FullCase[] =>
  takeCases(decisions.flatMap((d) => d.cases.map((c) => ({ ...c, rule, repo: d.repo, fix: d.number }))));

/** Section 3: candidates are decided in order, with none skipped, until there are 30 cases or none are left. */
export function screeningProblems(rule: RuleId, candidates: Candidate[], decisions: Decision[]): string[] {
  const out: string[] = [];
  decisions.forEach((d, i) => {
    const c = candidates[i];
    if (!c || c.repo !== d.repo || c.number !== d.number)
      out.push(`${rule}: decision ${i + 1} is ${d.repo}#${d.number}, but candidate ${i + 1} is ${c ? `${c.repo}#${c.number}` : "missing"}`);
    else if (c.bot && d.decision === "accepted") out.push(`${rule}: ${d.repo}#${d.number} was written by a bot, so it cannot be accepted`);
  });
  const n = casesOf(rule, decisions).length;
  if (!out.length && n < CASES_PER_RULE && decisions.length < candidates.length)
    out.push(`${rule}: ${n} cases and ${candidates.length - decisions.length} candidates left to screen`);
  return out;
}

/** The sample, fixed once when the owner's check starts. Later corrections do not change it. */
export interface Sheet {
  rules: Partial<
    Record<
      RuleId,
      {
        /** Every case, and every rejected candidate, when the check started: id to content hash. */
        cases: Record<string, string>;
        rejected: Record<string, string>;
        /** The ids the owner must check first. */
        sample: { accepted: string[]; rejected: string[] };
      }
    >
  >;
}

/** Appended, never edited. `hash` ties the verdict to the exact content that was checked. */
export const Verdict = z.strictObject({
  id: z.string().min(1),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  verdict: z.enum(["correct", "wrong"]),
  note: z.string().optional(),
  checked_by: z.literal("owner"),
  at: z.string().min(1),
});
export type Verdict = z.infer<typeof Verdict>;

/** What the owner judges about a decision. Screening notes and the rescreened mark are left out. */
export const decisionHash = (d: Decision) => listHash({ decision: d.decision, reason: d.reason, evidence: d.evidence, cases: d.cases });

/** A case, with the evidence it was accepted on, so a change to either needs a new verdict. */
const caseHash = (c: FullCase, decisions: Decision[]) => {
  const d = decisions.find((x) => x.repo === c.repo && x.number === c.fix);
  return listHash({ case: c, reason: d?.reason, evidence: d?.evidence });
};

export function makeSheet(screened: Partial<Record<RuleId, Decision[]>>): Sheet {
  const rules: Sheet["rules"] = {};
  for (const rule of VERSION_1_RULES) {
    const decisions = screened[rule] ?? [];
    const cases = casesOf(rule, decisions);
    const rejected = decisions.filter((d) => d.decision === "rejected");
    const asCase = (d: Decision): BugCase => ({ rule, repo: d.repo, fix: d.number, bug: "" });
    rules[rule] = {
      cases: Object.fromEntries(cases.map((c) => [caseId(c), caseHash(c, decisions)])),
      rejected: Object.fromEntries(rejected.map((d) => [decisionId(rule, d), decisionHash(d)])),
      sample: {
        accepted: ownerSample(cases, "accepted").map(caseId),
        rejected: ownerSample(rejected.map(asCase), "rejected").map((c) => `${rule}:${c.repo}#${c.fix}`),
      },
    };
  }
  return { rules };
}

export interface ToCheck {
  id: string;
  hash: string;
  kind: "case" | "rejected";
}

/**
 * Section 5. What the owner still has to check, and what has to be fixed
 * first. The cases may be frozen only when both lists are empty.
 */
export function ownerCheck(
  sheet: Sheet,
  screened: Partial<Record<RuleId, Decision[]>>,
  verdicts: Verdict[],
): { toCheck: ToCheck[]; problems: string[] } {
  const toCheck: ToCheck[] = [];
  const problems: string[] = [];
  for (const rule of VERSION_1_RULES) {
    const s = sheet.rules[rule];
    if (!s) {
      problems.push(`${rule}: not in the check sheet`);
      continue;
    }
    const decisions = screened[rule] ?? [];
    const now = new Map(casesOf(rule, decisions).map((c) => [caseId(c), caseHash(c, decisions)]));
    const byId = new Map(decisions.map((d) => [decisionId(rule, d), d]));
    const on = (id: string, hash: string) => verdicts.filter((v) => v.id === id && v.hash === hash).at(-1)?.verdict;
    // The sample is judged on the versions fixed in the sheet, and the first
    // verdict counts: correcting a mistake does not make it one fewer mistake.
    const first = (id: string, hash: string) => verdicts.find((v) => v.id === id && v.hash === hash)?.verdict;

    const missing: ToCheck[] = [];
    let wrongCases = 0;
    let wrongRejected = 0;
    for (const id of s.sample.accepted) {
      const v = first(id, s.cases[id]!);
      if (!v) missing.push({ id, hash: s.cases[id]!, kind: "case" });
      else if (v === "wrong") wrongCases++;
    }
    for (const id of s.sample.rejected) {
      const v = first(id, s.rejected[id]!);
      if (!v) missing.push({ id, hash: s.rejected[id]!, kind: "rejected" });
      else if (v === "wrong") wrongRejected++;
    }
    if (missing.length) {
      const changed = missing.filter((m) => {
        if (m.kind === "case") return now.get(m.id) !== m.hash;
        const d = byId.get(m.id);
        return !d || decisionHash(d) !== m.hash;
      });
      if (changed.length) problems.push(`${rule}: sampled records changed before the owner checked them: ${changed.map((m) => m.id).join(", ")}`);
      toCheck.push(...missing);
      continue; // The rest depends on how many of these are wrong.
    }

    const checkAllCases = tooManyWrong(wrongCases, s.sample.accepted.length);
    for (const [id, hash] of now) {
      const v = on(id, hash);
      const everWrong = verdicts.some((x) => x.id === id && x.verdict === "wrong");
      if (v === "wrong") problems.push(`${id}: marked wrong, so it must be corrected or removed`);
      else if (v !== "correct" && (checkAllCases || everWrong || s.cases[id] !== hash)) toCheck.push({ id, hash, kind: "case" });
    }

    const rescreenAll = tooManyWrong(wrongRejected, s.sample.rejected.length);
    for (const [id, hash] of Object.entries(s.rejected)) {
      const d = byId.get(id);
      if (!d) {
        problems.push(`${id}: its decision is missing`);
        continue;
      }
      const current = decisionHash(d);
      if (rescreenAll && !d.rescreened) problems.push(`${id}: must be screened again`);
      if (on(id, hash) === "wrong" && current === hash) problems.push(`${id}: marked wrong, so its decision or reason must be corrected`);
      // A corrected rejection needs a new verdict. If it is accepted now, its cases are checked above, as new cases.
      else if (d.decision === "rejected" && current !== hash && verdicts.some((v) => v.id === id && v.verdict === "wrong")) {
        const v = on(id, current);
        if (v === "wrong") problems.push(`${id}: marked wrong again, so it must be corrected`);
        else if (v !== "correct") toCheck.push({ id, hash: current, kind: "rejected" });
      }
    }
  }
  return { toCheck, problems };
}
