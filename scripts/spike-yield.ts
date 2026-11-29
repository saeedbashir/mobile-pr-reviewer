/**
 * Milestone 0 yield spike, part 2: run configuration B0 (rule ids and one-line
 * names, no criteria) over the pull requests from spike-fetch, and count
 * findings per rule in constructs each pull request changed.
 *
 * These are unlabelled model findings with no criteria, so the counts are an
 * upper bound on true findings: they say whether 20 findings per rule is
 * reachable at all, not how many are real (plan sections 7 and 9).
 *
 * Usage:
 *   MPR_AUTH_MODE=subscription npm run spike:yield -- --repo openedx/openedx-app-ios [--limit 50] [--at merged|opening]
 * Writes eval/realworld/<owner>__<name>/spike-yield-<at>.json with rule, file and
 * line numbers only. Raw outputs and fetched source stay in the git-ignored cache.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseAuthMode } from "../src/claude.js";
import { fileChange, isChanged } from "../src/diff.js";
import { ParsedFile } from "../src/parse.js";
import { languageOf, rulesFor, skipReason, VERSION_1_RULES } from "../src/rules.js";
import { isRuleId, RULE_IDS, type RuleId } from "../src/schema.js";
import type { Case, CaseFile } from "../eval/cases.js";
import { isConfigId, runConfig, type Outcome } from "../eval/configs.js";
import { arg, intArg } from "./args.js";
import { assertPublicRepo, fileAt, ghJson } from "./github.js";

const repo = arg("repo") ?? "";
if (!repo.includes("/")) throw new Error("--repo owner/name is required");
await assertPublicRepo(repo);
const limit = intArg("limit", 50);
const at = arg("at", "merged") as "merged" | "opening";
// --config B1 or C3 runs the product's configurations (rules files needed); B0 is the crude spike.
const config = arg("config", "B0")!;
if (!isConfigId(config)) throw new Error(`unknown config ${config}`);
// --before YYYY-MM-DD keeps pull requests merged before that date: a tuning window,
// leaving newer pull requests unseen for the report window.
const before = arg("before");
const concurrency = intArg("concurrency", 3);
// --window heldout names the output for a window the rules never saw (default: tune).
const windowName = arg("window", "tune")!;
if (!/^[a-z0-9-]+$/.test(windowName)) throw new Error("--window: lower-case letters, digits and hyphens");
// --rules picks the rules (default: version 1). Anything else, such as the development-only rules, tags the output file.
const ruleArg = arg("rules");
const chosenRules: RuleId[] = ruleArg ? ruleArg.split(",").filter(isRuleId) : VERSION_1_RULES;
if (ruleArg && chosenRules.length !== ruleArg.split(",").length) throw new Error(`unknown rule in --rules ${ruleArg}`);
const rulesTag = ruleArg ? `-${arg("tag", "rules")}` : "";
const MAX_FILES = 40;
const MAX_CHARS = 300_000;

const dir = join(process.cwd(), "eval", "realworld", repo.replace("/", "__"));
const cacheDir = join(process.cwd(), "eval", "realworld", "cache");
const prsFile = arg("prs", "spike-prs.json")!;
const { prs } = JSON.parse(await readFile(join(dir, prsFile), "utf8")) as {
  prs: { number: number; merged_head: string; base_ref: string; opening_commit: string | null; opening_fetchable: boolean }[];
};

interface Compare {
  merge_base_commit: { sha: string };
  files?: { filename: string; status: string; previous_filename?: string }[];
}

async function buildCase(pr: (typeof prs)[number], sha: string): Promise<{ c: Case | null; skipped: string[]; truncated: boolean }> {
  const cmp = await ghJson<Compare>([`repos/${repo}/compare/${pr.base_ref}...${sha}`]);
  const files: CaseFile[] = [];
  const skipped: string[] = [];
  let chars = 0;
  let truncated = false;
  for (const f of cmp.files ?? []) {
    if (f.status === "removed" || !languageOf(f.filename) || skipReason(f.filename, 0) !== null) continue;
    if (files.length >= MAX_FILES) {
      truncated = true;
      skipped.push(f.filename);
      continue;
    }
    const head = await fileAt(cacheDir, repo, sha, f.filename);
    if (head === null || skipReason(f.filename, Buffer.byteLength(head)) !== null || chars + head.length > MAX_CHARS) {
      skipped.push(f.filename);
      if (head !== null && chars + head.length > MAX_CHARS) truncated = true;
      continue;
    }
    const basePath = f.status === "added" ? null : (f.previous_filename ?? f.filename);
    const base = basePath ? await fileAt(cacheDir, repo, cmp.merge_base_commit.sha, basePath) : null;
    const change = fileChange(base, head);
    if (!isChanged(change)) continue;
    const language = languageOf(f.filename)!;
    files.push({ path: f.filename, base, head, change, language, parsed: await ParsedFile.parse(head, language) });
    chars += head.length;
  }
  if (!files.length) return { c: null, skipped, truncated };
  const meta = { kind: "clean", rule: null, expected: [], lookalikes: [] } as unknown as Case["meta"];
  return { c: { id: `${repo}#${pr.number}@${at}`, set: "dev", meta, files }, skipped, truncated };
}

const mode = parseAuthMode(process.env.MPR_AUTH_MODE);
const model = process.env.MPR_MODEL || "claude-sonnet-5-5";
const effort = process.env.MPR_EFFORT || "medium";
const rows: Record<string, unknown>[] = [];
if (before && prs.some((p) => typeof (p as { merged_at?: unknown }).merged_at !== "string")) {
  throw new Error(`${prsFile} has pull requests without merged_at, so --before cannot select a window`);
}
const queue = prs.filter((p) => !before || (p as { merged_at?: string }).merged_at! < before).slice(0, limit);
let next = 0;
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    while (next < queue.length) {
      const pr = queue[next++]!;
      const sha = at === "merged" ? pr.merged_head : pr.opening_fetchable ? pr.opening_commit : null;
      if (!sha) {
        rows.push({ number: pr.number, skipped: "no recoverable opening commit" });
        continue;
      }
      try {
        const { c, skipped, truncated } = await buildCase(pr, sha);
        if (!c) {
          rows.push({ number: pr.number, sha, skipped: "no reviewable source files", files_skipped: skipped.length });
          continue;
        }
        const rules = chosenRules.filter((r) => c.files.some((f) => rulesFor(f.path).includes(r)));
        const { outcome, raw } = await runConfig(config, c, 1, 1, {
          mode,
          model,
          effort,
          maxBudgetUsdPerCall: 2,
          timeoutMs: 900_000,
          rulesDir: join(process.cwd(), "rules"),
          rules,
        });
        const rawDir = join(cacheDir, "raw", repo.replace("/", "__"), `${pr.number}-${at}-${config}${rulesTag}`);
        await mkdir(rawDir, { recursive: true });
        await Promise.all(raw.map((r, i) => writeFile(join(rawDir, `call${i + 1}.json`), r)));
        const strip = (fs: Outcome["findings"]) => fs.map((f) => ({ rule: f.rule_id, file: f.file, line_start: f.line_start, line_end: f.line_end, pattern: f.detected_pattern }));
        rows.push({
          number: pr.number,
          sha,
          files_reviewed: c.files.length,
          files_skipped: skipped.length,
          truncated,
          ok: outcome.ok,
          failure: outcome.failure,
          findings_in_changed_constructs: strip(outcome.findings),
          findings_pre_existing: strip(outcome.preExisting),
          dropped_by_grounding: outcome.droppedGrounding.length,
          rejected_by_verifier: strip((outcome.rejectedByVerifier ?? []).map((x) => x.finding)),
          cost_usd_reported: outcome.costUsd,
          duration_ms: outcome.durationMs,
          tokens: outcome.calls.map((x) => x.usage),
        });
        console.error(`#${pr.number}: ${outcome.ok ? `${outcome.findings.length} in changed constructs, ${outcome.preExisting.length} pre-existing` : `failed ${outcome.failure}`}`);
      } catch (e) {
        rows.push({ number: pr.number, sha, error: String(e).slice(0, 300) });
        console.error(`#${pr.number}: error ${String(e).slice(0, 120)}`);
      }
    }
  }),
);

rows.sort((a, b) => (b.number as number) - (a.number as number));
const reviewed = rows.filter((r) => r.ok === true);
const perRule = Object.fromEntries(
  RULE_IDS.map((rule: RuleId) => {
    const changed = reviewed.reduce((n, r) => n + (r.findings_in_changed_constructs as { rule: string }[]).filter((f) => f.rule === rule).length, 0);
    const pre = reviewed.reduce((n, r) => n + (r.findings_pre_existing as { rule: string }[]).filter((f) => f.rule === rule).length, 0);
    const perPr = reviewed.length ? changed / reviewed.length : 0;
    // With zero findings, the rule of three gives a 95% upper bound of 3/N per pull request.
    const upper = changed === 0 && reviewed.length ? 3 / reviewed.length : null;
    return [
      rule,
      {
        in_changed_constructs: changed,
        pre_existing: pre,
        per_pull_request: perPr,
        pull_requests_for_20: perPr ? Math.ceil(20 / perPr) : null,
        pull_requests_for_20_at_least: upper ? Math.ceil(20 / upper) : null,
      },
    ];
  }),
);
const summary = {
  repo,
  rules: chosenRules,
  at,
  config,
  window: before ? `merged before ${before} (${windowName === "tune" ? "tuning window" : `${windowName} window`})` : "most recent",
  model,
  effort,
  mode,
  ran_at: new Date().toISOString(),
  pull_requests_considered: queue.length,
  reviewed: reviewed.length,
  failed: rows.filter((r) => r.ok === false || r.error).length,
  skipped: rows.filter((r) => r.skipped).length,
  truncated: rows.filter((r) => r.truncated).length,
  per_rule: perRule,
  reported_cost_usd_total: reviewed.reduce((n, r) => n + (r.cost_usd_reported as number), 0),
  input_tokens_total: reviewed.reduce(
    (n, r) =>
      n +
      (r.tokens as Record<string, { inputTokens: number; cacheCreationInputTokens: number; cacheReadInputTokens: number }>[])
        .flatMap((c) => Object.values(c))
        .reduce((a, u) => a + u.inputTokens + u.cacheCreationInputTokens + u.cacheReadInputTokens, 0),
    0,
  ),
  caution:
    config === "B0"
      ? "Configuration B0 has no criteria and reviews a whole pull request in one call, with truncation at 40 files or 300,000 characters. Nothing here is labelled. The counts are a rough, lower-sensitivity estimate of how often the model flags these classes, not a bound on true findings."
      : `Configuration ${config} with the rule files, at ${at} heads, with truncation at 40 files or 300,000 characters. Findings are unlabelled here; labels live in the write-up. Failed pull requests are counted as failed, not as clean.`,
  input_tokens_all_rows: rows.reduce(
    (n, r) =>
      n +
      ((r.tokens as Record<string, { inputTokens: number; cacheCreationInputTokens: number; cacheReadInputTokens: number }>[] | undefined) ?? [])
        .flatMap((c) => Object.values(c))
        .reduce((a, u) => a + u.inputTokens + u.cacheCreationInputTokens + u.cacheReadInputTokens, 0),
    0,
  ),
};
await writeFile(join(dir, config === "B0" && !before ? `spike-yield-${at}.json` : `${windowName}-${config}-${at}${before ? `-before-${before}` : ""}${rulesTag}.json`), JSON.stringify({ summary, pull_requests: rows }, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
