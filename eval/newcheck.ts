/**
 * The choosing and result rules of docs/new-project-check.md. Pure functions:
 * no network, no git, no model calls. A test checks the numbers against the
 * published plan. Do not change one without a dated change to the plan.
 */
import { z } from "zod";
import { inHashOrder } from "./bugfix.js";
import { LABELS, type LabelValue } from "./bugfix-fresh.js";

/** The commit that published the plan and the candidate rule. */
export const PLAN_COMMIT = "f89620f86e2f266132745ca5e7631d01d59482a8";
/**
 * The commit with the plan's latest dated change. On 2 December 2026, projects
 * were found one group at a time (00f5aae), and React Native pull requests had
 * to change a file in the app (this commit).
 */
export const PLAN_CHANGE_COMMIT = "cb61d86da5c3bc30f65d8b727527b66e01d9a056";
/**
 * The plan page's latest commit. Listing group 1 (016e1c5), the restart of
 * 7 December 2026 (8adef59), and the restarted group 1 (this commit) added to the page.
 */
export const PLAN_PAGE_COMMIT = "9fd224e86a93cb9884175c93f727a1dd7ce4f243";
/** Section 1: the hash of the four rule files reviewed, as the evaluation harness works it out. */
export const CANDIDATE_RULES_HASH = "4c978a73bcb73b58dc2dc3208e643836b6fa83b6a017a4977e97451ba09e9c26";
/** First and last merge day, both included, in UTC. */
export const WINDOW = { start: "2026-07-01", end: "2026-11-30" } as const;
export const STARS = { min: 100, max: 499 } as const;
export const PRS_PER_PROJECT = 20;
export const GROUPS = 2;
/** Projects of each kind in one group. */
export const PER_GROUP = { swift: 3, typescript: 2 } as const;
export const BATCHES_PER_GROUP = 5;
export const MIN_FINDINGS = 5;
export const MIN_FINISHED = 0.95;

export interface Pull {
  number: number;
  base: string;
  head: string;
  merged_at: string;
}
export interface Project {
  repo: string;
  pulls: Pull[];
}

const ownerOf = (repo: string) => repo.toLowerCase().split("/")[0]!;

export const inProjectOrder = <T extends { repo: string }>(xs: T[]): T[] => inHashOrder(xs, (x) => x.repo.toLowerCase());
export const inPullOrder = <T extends { number: number }>(repo: string, xs: T[]): T[] =>
  inHashOrder(xs, (x) => `${repo.toLowerCase()}#${x.number}`);

/** Second change of 2 December 2026: whether a file is inside one of the app folders ("" is the repository's root). */
export const inAppFolder = (path: string, folders: string[]): boolean => folders.some((f) => path.startsWith(f));

/** Merged on a day in the window, in UTC. */
export function inWindow(mergedAt: string): boolean {
  const t = Date.parse(mergedAt);
  if (Number.isNaN(t)) return false;
  const day = new Date(t).toISOString().slice(0, 10);
  return day >= WINDOW.start && day <= WINDOW.end;
}

/**
 * Takes projects in hash order until there are `count`, with one per GitHub
 * owner. `owners` is shared between the two languages. `check` returns the
 * project, or null when it does not qualify, and runs only as far as needed.
 */
export async function pickProjects<T extends { repo: string }>(
  candidates: T[],
  count: number,
  owners: Set<string>,
  check: (c: T) => Promise<Project | null>,
): Promise<Project[]> {
  const out: Project[] = [];
  for (const c of inProjectOrder(candidates)) {
    if (out.length >= count) break;
    if (owners.has(ownerOf(c.repo))) continue;
    const p = await check(c);
    if (!p) continue;
    if (p.pulls.length !== PRS_PER_PROJECT) throw new Error(`${p.repo}: ${p.pulls.length} pull requests, not ${PRS_PER_PROJECT}`);
    owners.add(ownerOf(c.repo));
    out.push(p);
  }
  return out;
}

/** Groups 1 to `upTo`, each with its Swift projects first. Null when there are not enough projects for them all. */
export function makeGroups(swift: Project[], typescript: Project[], upTo: number = GROUPS): Project[][] | null {
  if (!Number.isInteger(upTo) || upTo < 1 || upTo > GROUPS) throw new Error(`not a group number: ${upTo}`);
  if (swift.length !== upTo * PER_GROUP.swift || typescript.length !== upTo * PER_GROUP.typescript) return null;
  return Array.from({ length: upTo }, (_, g) => [
    ...swift.slice(g * PER_GROUP.swift, (g + 1) * PER_GROUP.swift),
    ...typescript.slice(g * PER_GROUP.typescript, (g + 1) * PER_GROUP.typescript),
  ]);
}

/** One batch, numbered from 1: the next 4 pull requests from each of the group's projects. */
export function batchOf(group: Project[], batch: number): { repo: string; pull: Pull }[] {
  if (!Number.isInteger(batch) || batch < 1 || batch > BATCHES_PER_GROUP) throw new Error(`not a batch number: ${batch}`);
  const n = PRS_PER_PROJECT / BATCHES_PER_GROUP;
  return group.flatMap((p) => p.pulls.slice((batch - 1) * n, batch * n).map((pull) => ({ repo: p.repo, pull })));
}

/** The owner's label for one distinct finding. A false one names its cause, and the same cause uses the same name. */
export interface Judged {
  label: LabelValue;
  cause?: string;
}

const count = (xs: Judged[], l: LabelValue) => xs.filter((x) => x.label === l).length;

/** Section 6: why the check must stop, or null. Checked after every batch, once its findings are labelled. */
export function clearProblem(findings: Judged[]): string | null {
  const causes = new Map<string, number>();
  for (const f of findings) {
    if (f.label !== "false") continue;
    const cause = f.cause?.trim().toLowerCase();
    if (!cause) throw new Error("a false finding has no cause");
    causes.set(cause, (causes.get(cause) ?? 0) + 1);
  }
  const repeated = [...causes].find(([, n]) => n >= 2);
  if (repeated) return `${repeated[1]} false findings have the same cause: ${repeated[0]}`;
  const extra = count(findings, "false") - count(findings, "true");
  return extra >= 3 ? `${extra} more findings are false than true` : null;
}

/** Section 4: group 2 runs only when group 1 is finished, has fewer than 5 findings, and shows no clear problem. */
export function needsGroup2(group1: Judged[], group1Done: boolean): boolean {
  return group1Done && group1.length < MIN_FINDINGS && clearProblem(group1) === null;
}

export type Outcome = "meets the bar" | "unclear" | "clear problem";

/** Section 6. `planned` is every review in the groups that were run, and `finished` the ones that did not fail. */
export function outcome(findings: Judged[], planned: number, finished: number): Outcome {
  if (clearProblem(findings)) return "clear problem";
  const t = count(findings, "true");
  const enough = planned > 0 && finished / planned >= MIN_FINISHED && findings.length >= MIN_FINDINGS;
  return enough && t > findings.length - t ? "meets the bar" : "unclear";
}

const Key = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * Section 5: the owner's label for one distinct finding, added once and never
 * changed. A false one has a cause, written before it is compared with the
 * others, and says whether it is a real bug that the rule does not cover.
 */
export const OwnerLabel = z
  .strictObject({
    key: Key,
    label: z.enum(LABELS),
    cause: z.string().trim().min(1).optional(),
    /** An earlier false finding that the owner says has the same cause. */
    same_cause_as: Key.optional(),
    real_bug: z.boolean().optional(),
    note: z.string().optional(),
    group: z.number().int().min(1).max(GROUPS),
    batch: z.number().int().min(1).max(BATCHES_PER_GROUP),
    at: z.string().min(1),
  })
  .superRefine((l, ctx) => {
    const isFalse = l.label === "false";
    if (isFalse && (!l.cause || l.real_bug === undefined)) ctx.addIssue({ code: "custom", message: "a false finding needs a cause and real_bug" });
    if (!isFalse && (l.cause || l.same_cause_as || l.real_bug !== undefined))
      ctx.addIssue({ code: "custom", message: "only a false finding has a cause or real_bug" });
  });
export type OwnerLabel = z.infer<typeof OwnerLabel>;

/**
 * The labels as section 6 reads them. A false finding that the owner linked to
 * an earlier one takes that one's cause, so the two count as the same cause.
 */
export function judgedOf(labels: OwnerLabel[]): Map<string, Judged> {
  const out = new Map<string, Judged>();
  for (const l of labels) {
    if (out.has(l.key)) throw new Error(`${l.key}: labelled twice; a change is a separate correction`);
    if (l.label !== "false") {
      out.set(l.key, { label: l.label });
      continue;
    }
    let cause = l.cause!;
    if (l.same_cause_as) {
      const earlier = out.get(l.same_cause_as);
      if (earlier?.label !== "false") throw new Error(`${l.key}: same_cause_as must name an earlier false finding`);
      cause = earlier.cause!;
    }
    out.set(l.key, { label: "false", cause });
  }
  return out;
}

/** What has happened so far, for deciding whether a batch may start. */
export interface Progress {
  /** Finished batches of each group: every review in them succeeded or has no retries left. */
  finished: Record<number, number[]>;
  /** Every distinct finding in the finished batches. */
  findings: string[];
  labels: OwnerLabel[];
}

/** Why this batch may not start yet, or null. Batches run in order, and each starts only once everything before it is labelled. */
export function batchBlocker(group: number, batch: number, p: Progress): string | null {
  if (!Number.isInteger(group) || group < 1 || group > GROUPS) return `not a group: ${group}`;
  if (!Number.isInteger(batch) || batch < 1 || batch > BATCHES_PER_GROUP) return `not a batch number: ${batch}`;
  const done = (g: number) => p.finished[g] ?? [];
  if (done(group).includes(batch)) return `group ${group}, batch ${batch} is already finished`;
  for (let b = 1; b < batch; b++) if (!done(group).includes(b)) return `group ${group}, batch ${b} must finish first`;
  const judged = judgedOf(p.labels);
  const left = p.findings.filter((k) => !judged.has(k)).length;
  if (left) return `${left} finding(s) still need the owner's label`;
  const all = p.findings.map((k) => judged.get(k)!);
  const problem = clearProblem(all);
  if (problem) return `clear problem: ${problem}. The check stops here`;
  if (group === 2 && batch === 1) {
    const group1Done = done(1).length === BATCHES_PER_GROUP;
    if (!needsGroup2(all, group1Done)) return group1Done ? "group 2 is not needed: group 1 has 5 or more findings" : "group 1 must finish first";
  }
  return null;
}
