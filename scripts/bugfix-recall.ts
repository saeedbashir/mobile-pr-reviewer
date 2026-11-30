/**
 * The one run of the bug-fix test, and its score (protocol section 6).
 *
 *   MPR_AUTH_MODE=subscription npm run bugfix:recall -- run
 *       Reviews each original pull request three times. If a usage limit
 *       pauses it, run it again and it carries on.
 *   npm run bugfix:recall -- explain
 *       The owner reads each matched finding, in their own terminal.
 *   npm run bugfix:recall -- score
 *       Writes results/test/recall.json. It holds no source code.
 *
 * Raw outputs stay in results/runs/, which is git-ignored.
 */
import { join } from "node:path";
import { cliVersion, parseAuthMode } from "../src/claude.js";
import { VERSION_1_RULES } from "../src/rules.js";
import { ACTION_DEFAULTS as D, findMatches, NOT_RUN, Paused, REPEATS, runReviews, scoreRecall, targetId, targetsOf, type Loaded } from "../eval/bugfix-run.js";
import type { Case } from "../eval/cases.js";
import { runConfig, type Outcome } from "../eval/configs.js";
import { readOutcomes } from "../eval/run.js";
import { requireFreeze } from "./bugfix-git.js";
import { git, selectAt } from "./bugfix-repo.js";
import { askOwner, frozenCases, localCopy, readJson, ROOT, writeJson, type FrozenCase } from "./bugfix-store.js";

/** A fixed folder: the test is run once. */
const RUN = join(ROOT, "results", "runs", "bugfix-recall");
const EXPLAINED = join(ROOT, "results", "test", "recall-explanations.json");
const RESULT = join(ROOT, "results", "test", "recall.json");
const rules = [...VERSION_1_RULES];

async function run(cases: FrozenCase[], hash: string, rulesCommit: string): Promise<void> {
  const mode = parseAuthMode(process.env.MPR_AUTH_MODE);
  await runReviews({
    dir: RUN,
    targets: targetsOf(cases),
    repeats: REPEATS,
    settings: { ...D, mode, rules, cli: await cliVersion(), cases: hash, frozen_at: rulesCommit },
    review: async ({ target, repeat, attempt }) => {
      const dir = await localCopy(target.repo, [target.base, target.head]);
      if (!dir) return null;
      const { files } = await selectAt(dir, target.base, target.head, rules, D.max_files);
      const c = { id: target.id, set: "test", meta: { expected: [], lookalikes: [] }, files } as unknown as Case;
      return runConfig(D.config, c, repeat, attempt, {
        mode,
        model: D.model,
        effort: D.effort,
        maxBudgetUsdPerCall: D.max_budget_usd_per_call,
        timeoutMs: D.timeout_ms,
        rulesDir: join(ROOT, "rules"),
        rules,
        innerConcurrency: 4,
        tokenBudget: { limit: D.max_run_tokens, used: 0 },
        keepPartial: true,
      });
    },
  });
  console.log("Every review is done. Next: explain.");
}

/** Reloads the files each review read, so matching sees the same code. */
async function load(cases: FrozenCase[], outcomes: Outcome[]): Promise<Loaded[]> {
  const gone = new Set(outcomes.filter((o) => o.failure === NOT_RUN).map((o) => o.caseId));
  const out: Loaded[] = [];
  for (const { original_merged_at, files: _hashes, ...c } of cases) {
    const ran = outcomes.some((o) => o.caseId === targetId(c) && o.ok);
    const dir = gone.has(targetId(c)) && !ran ? null : await localCopy(c.repo, [c.base, c.head]);
    if (!dir && ran) throw new Error(`${targetId(c)}: its code is missing locally and on GitHub, so its reviews cannot be scored`);
    const files = dir ? (await selectAt(dir, c.base, c.head, rules, D.max_files)).files : [];
    out.push({ c, originalMergedAt: original_merged_at, files });
  }
  return out;
}

async function explain(loaded: Loaded[], outcomes: Outcome[]): Promise<void> {
  const verdicts = (await readJson<Record<string, boolean>>(EXPLAINED)) ?? {};
  const todo = findMatches(loaded, outcomes).filter((m) => !(m.key in verdicts));
  for (const [i, m] of todo.entries()) {
    const l = loaded.find((x) => m.case === `${x.c.rule}:${x.c.repo}#${x.c.fix}:${x.c.bug}`)!;
    const url = `https://github.com/${l.c.repo}`;
    console.log(`\n${"=".repeat(90)}\n[${i + 1}/${todo.length}] ${m.case}, run ${m.repeat}`);
    console.log(`Known bug: ${url}/blob/${l.c.head}/${encodeURI(l.c.file)}#L${l.c.line_start}-L${l.c.line_end}\nFix:       ${url}/pull/${l.c.fix}`);
    console.log(`\nThe finding, at lines ${m.finding.line_start}-${m.finding.line_end}:\n${m.finding.evidence}\n\n${m.finding.explanation}`);
    const a = await askOwner("\nDoes it explain the right bug? [y]es  [n]o  [q]uit > ", ["y", "n", "q"] as const);
    if (a === "q") return;
    verdicts[m.key] = a === "y";
    await writeJson(EXPLAINED, verdicts);
  }
  console.log("Every matched finding has been read. Next: score.");
}

const command = process.argv[2];
if (command !== "run" && command !== "explain" && command !== "score") throw new Error("usage: npm run bugfix:recall -- run | explain | score");
const window = await requireFreeze(ROOT);
const { cases, hash } = await frozenCases();
const rulesCommit = (await git(ROOT, ["rev-parse", "refs/tags/v2-rules-frozen^{commit}"])).trim();
if (command === "run") {
  try {
    await run(cases, hash, rulesCommit);
  } catch (e) {
    if (!(e instanceof Paused)) throw e;
    console.error(e.message);
    process.exitCode = 2;
  }
} else {
  const outcomes = await readOutcomes(RUN);
  const loaded = await load(cases, outcomes);
  if (command === "explain") await explain(loaded, outcomes);
  else {
    const explained = new Map(Object.entries((await readJson<Record<string, boolean>>(EXPLAINED)) ?? {}));
    const results = scoreRecall(loaded, outcomes, explained, window.start);
    const matched = new Set(findMatches(loaded, outcomes).map((m) => `${m.case}:${m.repeat}`));
    const failed = outcomes.filter((o) => !o.ok).map((o) => ({ review: o.caseId, repeat: o.repeat, attempt: o.attempt, failure: o.failure }));
    const perCase = loaded.map(({ c }) => {
      const id = `${c.rule}:${c.repo}#${c.fix}:${c.bug}`;
      return { case: id, scope: c.scope, found_in_runs: Array.from({ length: REPEATS }, (_, i) => i + 1).filter((r) => matched.has(`${id}:${r}`)) };
    });
    const meta = await readJson<{ settings: unknown; started_at: string }>(join(RUN, "meta.json"));
    await writeJson(RESULT, { case_list_hash: hash, window, run: meta, results, per_case: perCase, failed_attempts: failed });
    console.log(JSON.stringify(results, null, 2));
    console.log("Wrote results/test/recall.json. Publish it as it is, good or bad.");
  }
}
