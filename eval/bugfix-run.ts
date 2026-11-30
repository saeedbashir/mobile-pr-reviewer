/**
 * Runs and scores the bug-fix test (protocol section 6). Reviews go through
 * runConfig, as in the Action, and matching is the frozen scorer's.
 */
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseResult } from "../src/claude.js";
import { VERSION_1_RULES } from "../src/rules.js";
import type { ModelFinding, RuleId } from "../src/schema.js";
import { listHash, recallStatus, repoBootstrap } from "./bugfix.js";
import { caseId, type FullCase } from "./bugfix-records.js";
import type { Case, CaseFile } from "./cases.js";
import type { Outcome } from "./configs.js";
import { readOutcomes, repairOutcomes } from "./run.js";
import { matches } from "./score.js";
import type { Interval } from "./stats.js";

/** The Action's defaults. A test checks them against action.yml. */
export const ACTION_DEFAULTS = {
  config: "B1",
  model: "claude-sonnet-5-5",
  effort: "medium",
  max_files: 40,
  max_budget_usd_per_call: 10,
  max_run_tokens: 1_000_000,
  timeout_ms: 600_000,
} as const;
export const REPEATS = 3;
/** One attempt and up to two retries. */
export const MAX_ATTEMPTS = 3;

/** One pull request to review, however many cases it holds. */
export interface Target {
  id: string;
  repo: string;
  pr: number;
  base: string;
  head: string;
}

export const targetId = (c: { repo: string; original_pr: number }) => `${c.repo}#${c.original_pr}`;

export function targetsOf(cases: FullCase[]): Target[] {
  const out = new Map<string, Target>();
  for (const c of cases) {
    const t: Target = { id: targetId(c), repo: c.repo, pr: c.original_pr, base: c.base, head: c.head };
    const same = out.get(t.id);
    if (same && (same.base !== t.base || same.head !== t.head)) throw new Error(`${t.id}: its cases give different commits`);
    out.set(t.id, t);
  }
  return [...out.values()];
}

/** A limit or sign-in problem on our side. It says nothing about the reviewer, so it must never count as a miss. */
const OUR_SIDE = /\b(usage|session|weekly|rate|spend(ing)?)[ -]?limit|hit your .{0,40}limit|limit (reached|exceeded)|too many requests|\b(401|403|429)\b|credit balance|authenticat|oauth|\/login|api key/i;

export type Next = "done" | "retry" | "pause";

/** What to do after one attempt. `raw` is the output of every call in it, including the grounding retry's. */
export function afterAttempt(o: Pick<Outcome, "ok" | "failure" | "attempt">, raw: string[]): Next {
  if (o.failure === "spawn-error" || o.failure === "auth-mismatch") return "pause";
  // Only the CLI's own error text is read, never what the model wrote.
  for (const text of raw) {
    const r = parseResult(text);
    if (r?.is_error === true && OUR_SIDE.test(String(r.result ?? ""))) return "pause";
  }
  if (o.ok) return "done";
  const service = o.failure === "cli-error" || o.failure === "no-result" || o.failure === "no-init";
  return service && o.attempt < MAX_ATTEMPTS ? "retry" : "done";
}

export class Paused extends Error {}

export interface ReviewJob {
  target: Target;
  repeat: number;
  attempt: number;
}

/**
 * Reviews every target `repeats` times and records every attempt. It resumes
 * where it stopped. `review` returns null when the repository or commit no
 * longer exists, which is recorded as not run.
 */
export async function runReviews(o: {
  dir: string;
  targets: Target[];
  repeats: number;
  /** What must be identical when a run resumes. */
  settings: unknown;
  review: (job: ReviewJob) => Promise<{ outcome: Outcome; raw: string[] } | null>;
  log?: (line: string) => void;
}): Promise<void> {
  const log = o.log ?? console.error;
  await mkdir(join(o.dir, "raw"), { recursive: true });
  const meta = { settings: o.settings, targets: listHash(o.targets), repeats: o.repeats };
  const metaPath = join(o.dir, "meta.json");
  let previous: { hash?: string } | null = null;
  try {
    previous = JSON.parse(await readFile(metaPath, "utf8")) as { hash?: string };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  if (previous && previous.hash !== listHash(meta)) throw new Error("this run was started with different settings or cases, so it cannot be resumed");
  if (!previous) await writeFile(metaPath, JSON.stringify({ ...meta, hash: listHash(meta), started_at: new Date().toISOString() }, null, 2) + "\n");

  await repairOutcomes(o.dir);
  const done = await readOutcomes(o.dir);
  for (const target of o.targets) {
    for (let repeat = 1; repeat <= o.repeats; repeat++) {
      const mine = done.filter((x) => x.caseId === target.id && x.repeat === repeat).sort((a, b) => a.attempt - b.attempt);
      const last = mine.at(-1);
      let attempt = (last?.attempt ?? 0) + 1;
      // A recorded attempt was never a pause, so its failure kind alone says whether it can be retried.
      let next: Next = last ? afterAttempt(last, []) : "retry";
      while (next === "retry") {
        const r = await o.review({ target, repeat, attempt });
        const name = `${target.id.replace(/[^A-Za-z0-9._-]+/g, "_")}-${repeat}-${attempt}`;
        const outcome = r?.outcome ?? notRun(target, repeat, attempt);
        next = r ? afterAttempt(outcome, r.raw) : "done";
        if (next === "pause") {
          await appendFile(
            join(o.dir, "pauses.jsonl"),
            JSON.stringify({ target: target.id, repeat, attempt, failure: outcome.failure ?? "grounding retry", at: new Date().toISOString() }) + "\n",
          );
          throw new Paused(`paused at ${target.id}, run ${repeat}: a usage limit, sign-in or start-up problem. Nothing was counted. Fix it and run this again.`);
        }
        // Raw first: if it stops in between, the attempt is simply run again.
        await writeFile(join(o.dir, "raw", `${name}.json`), JSON.stringify(r?.raw ?? []));
        await appendFile(join(o.dir, "outcomes.jsonl"), JSON.stringify(outcome) + "\n");
        log(`${target.id} run ${repeat}, attempt ${attempt}: ${outcome.ok ? `${outcome.findings.length} finding(s)` : outcome.failure}`);
        attempt++;
      }
    }
  }
}

export const NOT_RUN = "not-run";

function notRun(t: Target, repeat: number, attempt: number): Outcome {
  return {
    config: ACTION_DEFAULTS.config, caseId: t.id, repeat, attempt, ok: false, failure: NOT_RUN,
    reason: "the repository or commit no longer exists", findings: [], preExisting: [], droppedGrounding: [],
    other: [], outOfScope: [], calls: [], costUsd: 0, durationMs: 0,
  };
}

/** The last attempt at one review, if there was one. */
const finalAttempt = (outcomes: Outcome[], target: string, repeat: number) =>
  outcomes.filter((x) => x.caseId === target && x.repeat === repeat).sort((a, b) => a.attempt - b.attempt).at(-1);

/** Stops unless every review finished: it succeeded, or failed with no retries left. */
export function assertFinished(targets: string[], outcomes: Outcome[], repeats: number): void {
  for (const t of targets)
    for (let r = 1; r <= repeats; r++) {
      const o = finalAttempt(outcomes, t, r);
      if (!o || afterAttempt(o, []) !== "done") throw new Error(`${t}, run ${r}: the run is not finished`);
    }
}

/** One case with everything the score needs. `files` are the ones the Action would have read. */
export interface Loaded {
  c: FullCase;
  originalMergedAt: string;
  files: CaseFile[];
}

export interface Match {
  /** Hash of the case, run and finding. The published verdicts use only this, so they hold no source code. */
  key: string;
  case: string;
  repeat: number;
  finding: ModelFinding;
}

/** Every finding that the frozen scorer matches to a known bug. */
export function findMatches(loaded: Loaded[], outcomes: Outcome[]): Match[] {
  const out: Match[] = [];
  for (const l of loaded) {
    const target = targetId(l.c);
    // Every known bug in the pull request is listed, so a construct with several falls back to its anchor lines.
    const expected = loaded
      .filter((x) => targetId(x.c) === target)
      .map(({ c }) => ({ rule: c.rule, file: c.file, anchor_line: c.anchor_line, line_start: c.line_start, line_end: c.line_end }));
    const asCase = { id: target, set: "test", meta: { expected, lookalikes: [] }, files: l.files } as unknown as Case;
    const mine = { rule: l.c.rule, file: l.c.file, anchor_line: l.c.anchor_line, line_start: l.c.line_start, line_end: l.c.line_end };
    for (const o of outcomes.filter((x) => x.caseId === target && x.ok))
      for (const finding of o.findings)
        if (matches(asCase, finding, mine)) {
          const id = caseId(l.c);
          out.push({ key: listHash({ case: id, repeat: o.repeat, finding }), case: id, repeat: o.repeat, finding });
        }
  }
  return out;
}

export interface RecallFigure extends Interval {
  mean: number;
}

export interface RuleResult {
  rule: RuleId;
  cases: number;
  repos: number;
  status: ReturnType<typeof recallStatus>;
  /** Hits over reviews: cases times repeats. */
  hits: number;
  explainedHits: number;
  possible: number;
  /** All cases. Null unless a percentage may be published. */
  main: RecallFigure | null;
  explained: RecallFigure | null;
  /** In-scope cases only (secondary). */
  inScope: { cases: number; hits: number; status: ReturnType<typeof recallStatus>; recall: RecallFigure | null };
  originalBeforeCutoff: number;
  /** Cases that could not be run because the code is gone. They count as misses. */
  notRun: number;
  /** Reviews that ended in failure, other than not run. They count as misses. */
  failedReviews: number;
  /** The plan's 60% floor, on the main result. Null when there is no percentage. */
  belowFloor: boolean | null;
}

/** `explains` holds the owner's verdict for each match. Scoring needs one for every match. */
export function scoreRecall(loaded: Loaded[], outcomes: Outcome[], explains: Map<string, boolean>, cutoffStart: string, repeats = REPEATS): RuleResult[] {
  const found = findMatches(loaded, outcomes);
  const unread = found.filter((m) => !explains.has(m.key));
  if (unread.length) throw new Error(`${unread.length} match(es) still need the owner's explanation check`);
  const final = (target: string, repeat: number) => finalAttempt(outcomes, target, repeat);
  assertFinished(loaded.map((l) => targetId(l.c)), outcomes, repeats);

  return VERSION_1_RULES.map((rule) => {
    const mine = loaded.filter((l) => l.c.rule === rule);
    const rows = mine.map((l) => {
      const ms = found.filter((m) => m.case === caseId(l.c));
      return {
        repo: l.c.repo,
        inScope: l.c.scope === "in_scope",
        hits: new Set(ms.map((m) => m.repeat)).size,
        explained: new Set(ms.filter((m) => explains.get(m.key)).map((m) => m.repeat)).size,
      };
    });
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    const figure = (rs: typeof rows, pick: (r: (typeof rows)[number]) => number): RecallFigure | null =>
      recallStatus(rs) === "percentage" ? repoBootstrap(rs.map((r) => ({ repo: r.repo, value: pick(r) / repeats }))) : null;
    const scoped = rows.filter((r) => r.inScope);
    const main = figure(rows, (r) => r.hits);
    const targets = [...new Set(mine.map((l) => targetId(l.c)))];
    const finals = targets.flatMap((t) => Array.from({ length: repeats }, (_, i) => final(t, i + 1)!));
    return {
      rule,
      cases: rows.length,
      repos: new Set(rows.map((r) => r.repo.toLowerCase())).size,
      status: recallStatus(rows),
      hits: sum(rows.map((r) => r.hits)),
      explainedHits: sum(rows.map((r) => r.explained)),
      possible: rows.length * repeats,
      main,
      explained: figure(rows, (r) => r.explained),
      inScope: { cases: scoped.length, hits: sum(scoped.map((r) => r.hits)), status: recallStatus(scoped), recall: figure(scoped, (r) => r.hits) },
      originalBeforeCutoff: mine.filter((l) => l.originalMergedAt.slice(0, 10) < cutoffStart).length,
      notRun: mine.filter((l) => final(targetId(l.c), 1)!.failure === NOT_RUN).length,
      failedReviews: finals.filter((o) => !o.ok && o.failure !== NOT_RUN).length,
      belowFloor: main ? main.mean < 0.6 : null,
    };
  });
}
