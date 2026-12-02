/**
 * The choosing and result rules of docs/new-project-check.md. Pure functions:
 * no network, no git, no model calls. A test checks the numbers against the
 * published plan. Do not change one without a dated change to the plan.
 */
import { inHashOrder } from "./bugfix.js";
import type { LabelValue } from "./bugfix-fresh.js";

/** The commit that published the plan and the candidate rule. */
export const PLAN_COMMIT = "f89620f86e2f266132745ca5e7631d01d59482a8";
/**
 * The commit with the plan's latest dated change. On 2 December 2026, projects
 * were found one group at a time (00f5aae), and React Native pull requests had
 * to change a file in the app (this commit).
 */
export const PLAN_CHANGE_COMMIT = "cb61d86da5c3bc30f65d8b727527b66e01d9a056";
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
