/**
 * First trial of the context check (docs/adr/0012-context-check.md, step 3 of
 * its plan). Every finding from public projects that already has a label is
 * checked twice: by the plain verifier (B1V's check) and by the context check
 * (B1X's). The first pass is not rerun; only the check is measured.
 *
 * These findings are tuning data: earlier labels were read while the rules
 * were changed, and they were read again to design this check. The result is
 * an indication, not a measurement.
 *
 *   MPR_AUTH_MODE=subscription npm run contexttrial -- run
 *       Checks every finding not yet checked. A usage limit stops it; run it again to carry on.
 *   npm run contexttrial -- summary
 *       Kept and dropped, per label, for each check.
 *
 * Results go to results/runs/contexttrial/ (git-ignored); the summary is published.
 */
import { execFile } from "node:child_process";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { CallLog, checkFinding, type RunSettings } from "../eval/configs.js";
import { cliVersion, parseAuthMode } from "../src/claude.js";
import { gitSource } from "../src/context.js";
import { languageOf, skipReason } from "../src/rules.js";
import type { ModelFinding, RuleId } from "../src/schema.js";
import { git, selectAt } from "./bugfix-repo.js";
import { localCopy } from "./bugfix-store.js";
import { fetchBlobs, prefetch, withRetries } from "./prefetch.js";

const run = promisify(execFile);
const ROOT = resolve(import.meta.dirname, "..");
const OUT = join(ROOT, "results", "runs", "contexttrial");
const RESULTS = join(OUT, "results.jsonl");
type Label = "true" | "plausible" | "false";

interface Item {
  id: string;
  source: string;
  repo: string;
  pr: number;
  base?: string;
  head?: string;
  rule: RuleId;
  file: string;
  line_start: number;
  line_end: number;
  evidence?: string;
  label: Label;
}

const readJson = async <T>(p: string): Promise<T> => JSON.parse(await readFile(join(ROOT, p), "utf8")) as T;

/** Every labelled finding from public code, with where to find it. */
async function items(): Promise<Item[]> {
  const out: Item[] = [];
  type Old = { key: string; repo: string; pr: number; rule: RuleId; file: string; line_start: number; line_end: number; label: Label };
  for (const [source, path] of [["held-out window", "eval/realworld/heldout-labels.json"], ["public tuning window", "eval/realworld/tune-v2-labels.json"]] as const) {
    const j = await readJson<Old[] | { labels: Old[] }>(path);
    for (const l of Array.isArray(j) ? j : j.labels) {
      out.push({ id: `${source}|${l.key}`, source, repo: l.repo, pr: l.pr, rule: l.rule, file: l.file, line_start: l.line_start, line_end: l.line_end, evidence: l.key.split("|").slice(3).join("|"), label: l.label });
    }
  }
  type Pull = { number: number; base: string; head: string };
  type List = { projects: { repo: string; pulls: Pull[] }[] };
  type Distinct = { key: string; target: string; finding: ModelFinding };
  for (const [source, list, run, labels] of [
    ["rule check for v0.3.0", "eval/rulecheck/list-v030.json", "results/runs/rulecheck-v030/distinct.json", "eval/rulecheck/labels.json"],
    ["ERR-SWALLOWED version 2 check", "eval/rulecheck/list-errv2.json", "results/runs/rulecheck-errv2/distinct.json", "eval/rulecheck/labels-errv2.json"],
  ] as const) {
    const l = await readJson<List>(list);
    const d = await readJson<Distinct[]>(run);
    const lab = (await readJson<{ labels: { key: string; label: Label }[] }>(labels)).labels;
    for (const x of d) {
      const [repo, n] = x.target.split("#") as [string, string];
      const pull = l.projects.find((p) => p.repo === repo)!.pulls.find((p) => p.number === Number(n))!;
      const label = lab.find((y) => y.key === x.key)!.label;
      const f = x.finding;
      out.push({ id: `${source}|${x.key}`, source, repo, pr: pull.number, base: pull.base, head: pull.head, rule: f.rule_id as RuleId, file: f.file, line_start: f.line_start, line_end: f.line_end, evidence: f.evidence, label });
    }
  }
  const g = await readJson<{ findings: { pull_request: string; rule: RuleId; file: string; lines: [number, number]; link: string; label: { key: string; label: Label } }[] }>("eval/newcheck/results/group1.json");
  const l1 = await readJson<List>("eval/newcheck/list-group1.json");
  for (const f of g.findings) {
    const [repo, n] = f.pull_request.split("#") as [string, string];
    const pull = l1.projects.find((p) => p.repo === repo)!.pulls.find((p) => p.number === Number(n))!;
    out.push({ id: `new-project check|${f.label.key}`, source: "new-project check", repo, pr: pull.number, base: pull.base, head: pull.head, rule: f.rule, file: f.file, line_start: f.lines[0], line_end: f.lines[1], label: f.label.label });
  }
  return out;
}

async function done(): Promise<Map<string, Record<string, unknown>>> {
  try {
    const lines = (await readFile(RESULTS, "utf8")).split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
    return new Map(lines.map((r) => [r.id as string, r]));
  } catch {
    return new Map();
  }
}

/** Puts every reviewable source file of the commit into the local copy, so searches never fetch one file at a time. */
async function fetchSources(dir: string, head: string) {
  const listed = await git(dir, ["ls-tree", "-r", "-z", head]);
  const ids = listed
    .split("\0")
    .filter(Boolean)
    .flatMap((e) => {
      const m = e.match(/^\d+ blob ([0-9a-f]{40})\t(.*)$/s);
      return m && languageOf(m[2]!) && !skipReason(m[2]!, 0) ? [m[1]!] : [];
    });
  for (let i = 0; i < ids.length; i += 2000) await withRetries(() => fetchBlobs(dir, ids.slice(i, i + 2000)));
}

async function check(item: Item, s: RunSettings) {
  let { base, head } = item;
  if (!base || !head) {
    const { stdout } = await run("gh", ["api", `repos/${item.repo}/pulls/${item.pr}`, "--jq", "[.base.sha,.head.sha]|join(\" \")"]);
    [base, head] = stdout.trim().split(" ") as [string, string];
  }
  const dir = await withRetries(() => localCopy(item.repo, [base!, head!]));
  if (!dir) throw new Error(`no local copy of ${item.repo}`);
  const mb = (await git(dir, ["merge-base", base, head])).trim();
  await withRetries(() => prefetch(dir, mb, head!, [item.rule]));
  const { files } = await selectAt(dir, mb, head, [item.rule], 10_000);
  const file = files.find((f) => f.path === item.file);
  if (!file) return { skipped: "the file is not among the reviewed files of this pull request" };
  await fetchSources(dir, head);
  const context = gitSource(async (args) => {
    try {
      return (await run("git", ["--no-optional-locks", ...args], { cwd: dir, env: { ...process.env, GIT_NO_LAZY_FETCH: "1" }, maxBuffer: 64 * 1024 * 1024 })).stdout;
    } catch {
      return null;
    }
  }, head);
  const lines = file.head.split("\n");
  const evidence = item.evidence || lines.slice(item.line_start - 1, Math.min(item.line_end, item.line_start + 5)).join("\n");
  const f: ModelFinding = {
    rule_id: item.rule, rule_detail: null, severity: "medium", file: item.file, line_start: item.line_start, line_end: item.line_end,
    detected_pattern: "", evidence, explanation: "", suggested_fix: "",
  };
  const log = await CallLog.open(s);
  try {
    const plain = await checkFinding(log, file, f, s, false);
    const withContext = await checkFinding(log, file, f, { ...s, context }, true);
    const costUsd = log.calls.reduce((a, c) => a + c.costUsd, 0);
    const failed = [plain, withContext].find((r) => r.failed);
    return {
      plain: { kept: plain.ok, failed: !!plain.failed, reason: plain.reason },
      context: { kept: withContext.ok, failed: !!withContext.failed, reason: withContext.reason, excerpts: withContext.excerpts?.map(({ text: _t, ...e }) => e) },
      costUsd,
      failure: failed?.reason,
    };
  } finally {
    await log.close();
  }
}

async function runAll() {
  const mode = parseAuthMode(process.env.MPR_AUTH_MODE);
  await mkdir(OUT, { recursive: true });
  const s: RunSettings = {
    mode, model: "claude-sonnet-5-5", effort: "medium", maxBudgetUsdPerCall: 2, timeoutMs: 600_000, rulesDir: join(ROOT, "rules"), rules: [],
  };
  console.log(`CLI ${await cliVersion()}`);
  const all = await items();
  const have = await done();
  for (const item of all) {
    if (have.has(item.id) && !have.get(item.id)!.failure) continue;
    const r = await check(item, s);
    await appendFile(RESULTS, JSON.stringify({ id: item.id, source: item.source, repo: item.repo, pr: item.pr, rule: item.rule, file: item.file, line: item.line_start, label: item.label, ...r }) + "\n");
    const p = r as { plain?: { kept: boolean }; context?: { kept: boolean; excerpts?: unknown[] }; skipped?: string; failure?: string };
    console.log(`${item.repo}#${item.pr} ${item.rule} ${item.label}: ${p.skipped ?? `plain ${p.plain!.kept ? "kept" : "dropped"}, context ${p.context!.kept ? "kept" : "dropped"} (${p.context!.excerpts?.length ?? 0} excerpts)`}`);
    if (p.failure) {
      console.error(`A check call failed: ${p.failure}. Stopping; run again to carry on.`);
      process.exitCode = 2;
      return;
    }
  }
  await summary();
}

async function summary() {
  const all = await items();
  const have = await done();
  const rows = all.map((i) => have.get(i.id)).filter((r): r is Record<string, unknown> => !!r && !r.failure && !r.skipped);
  const skipped = all.map((i) => have.get(i.id)).filter((r) => r?.skipped).length;
  const cost = [...have.values()].reduce((a, r) => a + ((r.costUsd as number) ?? 0), 0);
  console.log(`Checked ${rows.length} of ${all.length} findings (${skipped} skipped). Cost ${cost.toFixed(2)} USD.`);
  console.log("| Label | Findings | Kept by the plain check | Kept by the context check |\n|---|---|---|---|");
  for (const label of ["true", "plausible", "false"]) {
    const r = rows.filter((x) => x.label === label);
    const kept = (k: "plain" | "context") => r.filter((x) => (x[k] as { kept: boolean }).kept).length;
    console.log(`| ${label} | ${r.length} | ${kept("plain")} | ${kept("context")} |`);
  }
}

const cmd = process.argv[2];
if (cmd === "run") await runAll();
else if (cmd === "summary") await summary();
else console.error("usage: contexttrial run | summary");
