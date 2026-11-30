/**
 * The selection and reporting rules of docs/bug-fix-test-protocol.md, frozen
 * at v2-protocol-frozen. Pure functions: no network, no git, no model calls.
 * Do not change a value here without a dated change to the protocol.
 */
import { createHash } from "node:crypto";
import type { RuleId } from "../src/schema.js";
import { mulberry32, quantile, type Interval } from "./stats.js";

export type RepoList = "swift" | "typescript";

/** Section 2. The exact phrases, and which repository lists each rule searches. */
export const SEARCHES: Partial<Record<RuleId, { lists: RepoList[]; phrases: string[] }>> = {
  "SW-RETAIN-CYCLE": { lists: ["swift"], phrases: ["retain cycle", "reference cycle", "memory leak", "weak self"] },
  "IAP-TXN-LIFECYCLE": {
    lists: ["swift", "typescript"],
    phrases: ["finishTransaction", "finish transaction", "unfinished transaction", "acknowledge purchase"],
  },
  "RN-EFFECT-CLEANUP": {
    lists: ["typescript"],
    phrases: ["memory leak", "missing cleanup", "effect cleanup", "remove listener", "clearInterval", "clearTimeout"],
  },
  "RN-ASYNC-RACE": {
    lists: ["typescript"],
    phrases: ["race condition", "stale response", "stale request", "out of order", "AbortController"],
  },
};

/** Section 1. Every repository used so far. Private exclusions come from a local file, never from here. */
export const USED_REPOS = [
  "openedx/openedx-app-ios",
  "bluesky-social/social-app",
  "wikimedia/wikipedia-ios",
  "kickstarter/ios-oss",
  "mozilla-mobile/firefox-ios",
  "mattermost/mattermost-mobile",
  "RocketChat/Rocket.Chat.ReactNative",
  "Expensify/App",
];
export const REPOS_PER_LIST = 40;
export const MIN_STARS = 500;
export const MIN_MERGED_PRS = 50;
export const CASES_PER_RULE = 30;
export const CASES_PER_REPO = 3;
export const FRESH_PRS = 300;
export const SEARCH_LIMIT = 1000;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Sorted by the SHA-256 of each item's id, so nobody chooses what comes first. */
export function inHashOrder<T>(items: T[], id: (x: T) => string): T[] {
  return items
    .map((x) => ({ x, k: sha256(id(x)) }))
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0))
    .map(({ x }) => x);
}

/** Section 1: an Xcode project with an application target (not only a watch app, extension or framework). */
export const hasAppTarget = (pbxproj: string): boolean => /productType\s*=\s*"com\.apple\.product-type\.application"\s*;/.test(pbxproj);

/** Section 1: a package.json that depends on react-native, with an app configuration or a native folder beside it. */
export function isReactNativeApp(paths: string[], packageJson: { path: string; text: string }): boolean {
  let deps: Record<string, unknown> | undefined;
  try {
    deps = (JSON.parse(packageJson.text) as { dependencies?: Record<string, unknown> } | null)?.dependencies;
  } catch {
    return false;
  }
  if (!deps || !Object.hasOwn(deps, "react-native")) return false;
  const dir = packageJson.path.slice(0, -"package.json".length);
  return paths.some((p) => p.startsWith(dir) && /^(app\.json|app\.config\.[cm]?[jt]s|(ios|android)\/.+)$/.test(p.slice(dir.length)));
}

export interface Page<T> {
  total: number;
  items: T[];
}

/**
 * Section 2: splits a whole-number range (days, or stars) until every part is
 * under GitHub's 1,000-result limit. A single value that still reaches the
 * limit stops collection, because the results would be cut off silently.
 */
export async function searchRange<T>(lo: number, hi: number, fetch: (lo: number, hi: number) => Promise<Page<T>>): Promise<T[]> {
  if (lo > hi) return [];
  const page = await fetch(lo, hi);
  if (page.total < SEARCH_LIMIT) return page.items;
  if (lo === hi) throw new Error(`${page.total} results for the single value ${lo}: cannot split further`);
  const mid = Math.floor((lo + hi) / 2);
  return [...(await searchRange(lo, mid, fetch)), ...(await searchRange(mid + 1, hi, fetch))];
}

export interface BugCase {
  rule: RuleId;
  repo: string;
  /** The fix pull request. */
  fix: number;
  /** The same for every fix of one original bug. */
  bug: string;
}

/** Section 3: complete cases for one rule, given in screening order. */
export function takeCases<T extends BugCase>(inOrder: T[]): T[] {
  const perRepo = new Map<string, number>();
  const bugs = new Set<string>();
  const out: T[] = [];
  for (const c of inOrder) {
    if (out.length >= CASES_PER_RULE) break;
    const repo = c.repo.toLowerCase();
    const n = perRepo.get(repo) ?? 0;
    const bug = `${repo}:${c.bug}`;
    if (n >= CASES_PER_REPO || bugs.has(bug)) continue;
    perRepo.set(repo, n + 1);
    bugs.add(bug);
    out.push(c);
  }
  return out;
}

/** Section 5: what the owner checks for one rule. */
export function ownerSample<T extends BugCase>(cases: T[], kind: "accepted" | "rejected"): T[] {
  const n = kind === "accepted" ? Math.max(10, Math.ceil(cases.length / 4)) : 10;
  return inHashOrder(cases, (c) => `${c.repo}#${c.fix}:${c.rule}`).slice(0, n);
}

/** Section 5: more than 10% wrong means everything of that kind is checked. Whole numbers, so 1 in 10 is exact. */
export const tooManyWrong = (wrong: number, checked: number): boolean => checked > 0 && wrong * 10 > checked;

/** Section 6: what may be published for a rule. */
export function recallStatus(cases: { repo: string }[]): "percentage" | "counts only" | "not measured" {
  if (!cases.length) return "not measured";
  return cases.length >= 20 && new Set(cases.map((c) => c.repo.toLowerCase())).size >= 5 ? "percentage" : "counts only";
}

/** Sections 6 and 7: the mean over rows, with a 95% interval that resamples whole repositories. */
export function repoBootstrap(rows: { repo: string; value: number }[], iterations = 10_000, seed = 20261130): Interval & { mean: number } {
  if (!rows.length) throw new Error("no rows to resample");
  const groups = new Map<string, number[]>();
  for (const r of rows) {
    const key = r.repo.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), r.value]);
  }
  // Sorted, so the interval does not depend on the order of the rows.
  const repos = [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, values]) => ({ n: values.length, sum: [...values].sort((a, b) => a - b).reduce((a, b) => a + b, 0) }));
  const rand = mulberry32(seed);
  const means: number[] = [];
  for (let i = 0; i < iterations; i++) {
    let n = 0;
    let sum = 0;
    for (let j = 0; j < repos.length; j++) {
      const g = repos[Math.floor(rand() * repos.length)]!;
      n += g.n;
      sum += g.sum;
    }
    means.push(sum / n);
  }
  means.sort((a, b) => a - b);
  const total = repos.reduce((a, g) => ({ n: a.n + g.n, sum: a.sum + g.sum }), { n: 0, sum: 0 });
  return { mean: total.sum / total.n, low: quantile(means, 0.025), high: quantile(means, 0.975) };
}

/** Section 7: one pull request from each repository in turn, in name order, each repository's in hash order. */
export function pickFresh(prs: { repo: string; number: number }[], limit = FRESH_PRS): { repo: string; number: number }[] {
  const byRepo = new Map<string, { repo: string; number: number }[]>();
  for (const pr of inHashOrder(prs, (p) => `${p.repo}#${p.number}`)) byRepo.set(pr.repo, [...(byRepo.get(pr.repo) ?? []), pr]);
  const queues = [...byRepo.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, q]) => q);
  const out: { repo: string; number: number }[] = [];
  for (let round = 0; out.length < limit && queues.some((q) => round < q.length); round++)
    for (const q of queues) if (round < q.length && out.length < limit) out.push(q[round]!);
  return out;
}

/** JSON with sorted keys, so the same list always has the same hash. Array order is kept. */
export function listHash(value: unknown): string {
  const sorted = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sorted)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)]))
        : v;
  return sha256(JSON.stringify(sorted(value)));
}
