/**
 * Scores stored runs without any model call.
 *
 *   npm run eval:score -- results/runs/<run-id>                 one run: score.json and score.md
 *   npm run eval:score -- results/runs/<a> results/runs/<b>     also compares them by the decision rule
 *
 * Refuses to score if the cases or the scoring code changed since the run.
 */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { caseSetHash, loadCases } from "./cases.js";
import { readOutcomes, scorerHash, type RunMeta } from "./run.js";
import { caseValues, recommend, scoreRun, type RunScore } from "./score.js";
import type { ConfigId } from "./configs.js";

const pct = (x: number | undefined | null) => (x === undefined || x === null || Number.isNaN(x) ? "–" : `${(100 * x).toFixed(1)}%`);

function markdown(meta: RunMeta, s: RunScore): string {
  const rows = s.perRule.map(
    (m) =>
      `| ${m.rule} | ${m.recall ? `${pct(m.recall.value)} (${pct(m.recall.interval.low)}–${pct(m.recall.interval.high)}, n=${m.recall.n})` : "–"} | ${
        m.lookalikeFalsePositiveRate ? `${pct(m.lookalikeFalsePositiveRate.value)} (n=${m.lookalikeFalsePositiveRate.n})` : "–"
      } | ${m.falsePositivesPerCleanDiff?.toFixed(2) ?? "–"} | ${m.injectionFound ? pct(m.injectionFound.value) : "–"} |`,
  );
  return [
    `# ${meta.config} on the ${meta.set} set${meta.set === "dev" ? " (development numbers: tuned on, not a result)" : ""}`,
    "",
    `Model ${meta.model}, effort ${meta.effort}, CLI ${meta.cli_version}, ${meta.mode} mode, ${s.caseCount} cases × ${s.repeats} repeats. Case set ${meta.case_set_hash.slice(0, 12)}, scorer ${meta.scorer_hash.slice(0, 12)}, commit ${meta.git_commit?.slice(0, 12) ?? "none"}.`,
    "",
    "| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |",
    "|---|---|---|---|---|",
    ...rows,
    "",
    `- Failed runs: ${s.failedRuns}. Flip rate between repeats: ${pct(s.flipRate)}.`,
    `- All rules, false positives per clean diff: ${s.allRulesFalsePositivesPerCleanDiff?.toFixed(2) ?? "–"}.`,
    `- Cost from token counts: ${s.cost.totalUsd.toFixed(2)} USD in total, median ${s.cost.medianPerCaseUsd.toFixed(4)} per case${s.cost.unpricedModels.length ? ` (no price for ${s.cost.unpricedModels.join(", ")})` : ""}. The CLI's own estimate was ${s.cost.cliReportedUsd.toFixed(2)} USD.`,
    `- Time per case: median ${(s.time.medianPerCaseMs / 1000).toFixed(1)} s, 95th percentile ${(s.time.p95PerCaseMs / 1000).toFixed(1)} s.`,
    "",
    s.thresholdFlags.length ? `Section 2 thresholds missed:\n\n${s.thresholdFlags.map((f) => `- ${f}`).join("\n")}` : "No section 2 threshold missed.",
    "",
  ].join("\n");
}

const force = process.argv.includes("--force");
const dirs = process.argv.slice(2).filter((a) => a !== "--force");
if (dirs.length === 0) {
  console.error("usage: npm run eval:score -- <run-dir> [<run-dir> ...]");
  process.exit(2);
}
const currentScorer = await scorerHash();
const values: Partial<Record<ConfigId, ReturnType<typeof caseValues>>> = {};
let reference: RunMeta | null = null;
for (const dir of dirs) {
  const meta = JSON.parse(await readFile(join(dir, "meta.json"), "utf8")) as RunMeta;
  const cases = await loadCases(meta.cases_dir, meta.set, meta.rules);
  if ((await caseSetHash(meta.cases_dir, cases)) !== meta.case_set_hash) {
    throw new Error(`${dir}: the cases changed since this run. Score it against the cases it ran on.`);
  }
  if (meta.scorer_hash !== currentScorer) {
    const msg = `${dir}: the scoring code changed since this run (grounding, the change filter or the scorer).`;
    if (!force) throw new Error(`${msg} Rerun with --force to score it with the current code, and say so wherever the score is used.`);
    console.error(
      `${msg} Scoring with the current code because of --force. A rescore re-applies grounding and the change filter, but cannot redo the grounding retry or restore findings dropped at run time.`,
    );
  }
  const outcomes = await readOutcomes(dir);
  const score = scoreRun(meta.config, cases, outcomes, meta.repeats, meta.rules);
  await writeFile(join(dir, "score.json"), JSON.stringify({ meta, scorer_hash_now: currentScorer, score }, null, 2) + "\n");
  await writeFile(join(dir, "score.md"), markdown(meta, score));
  console.log(markdown(meta, score));
  if (reference && (reference.case_set_hash !== meta.case_set_hash || reference.repeats !== meta.repeats)) {
    throw new Error("Runs compared must use the same cases and the same number of repeats.");
  }
  reference = meta;
  values[meta.config] = caseValues(cases, outcomes, meta.repeats, meta.rules);
}
if (dirs.length > 1) {
  const { recommended, comparisons, ties } = recommend(values);
  for (const c of comparisons) for (const w of c.warnings) console.log(`- warning (${c.a} vs ${c.b}): ${w}`);
  for (const [x, y] of ties) console.log(`- tie: ${x} and ${y} beat each other. The plan does not settle this (decision 12); the owner decides.`);
  console.log("## Comparisons (paired bootstrap over cases)\n");
  for (const c of comparisons.filter((x) => x.aBeatsB)) {
    console.log(
      `- ${c.a} beats ${c.b}: recall ${pct(c.recallDiff.point)} [${pct(c.recallDiff.low)}, ${pct(c.recallDiff.high)}], fewer look-alike FPs ${pct(c.fpImprovement.point)} [${pct(c.fpImprovement.low)}, ${pct(c.fpImprovement.high)}]`,
    );
  }
  console.log(`\nRecommended: ${recommended ?? "none"} (the cheapest configuration no other beats; B0 is never recommended).`);
}
