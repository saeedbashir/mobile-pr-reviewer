/**
 * Runs a configuration over real commits from a local repository, read-only.
 *
 * Only `git log`, `git diff` and `git show` are used against the repository:
 * nothing is checked out, stashed, fetched or written there. Every commit's
 * diff (parent to commit, first parent for merges) is reviewed like a pull
 * request, and the findings, raw outputs and a summary go to --out, which must
 * be outside this repository: real-code results never enter the public repo
 * (plan section 6, decision 16).
 *
 * Usage:
 *   MPR_AUTH_MODE=subscription npx tsx scripts/review-local.ts \
 *     --repo ../some-app --out ../private-results/some-app \
 *     [--config C3] [--count 30] [--rules SW-RETAIN-CYCLE,IAP-TXN-LIFECYCLE] \
 *     [--match "finishTransaction|Transaction\\.updates"] [--since 2025-01-01] [--all]
 */
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseAuthMode } from "../src/claude.js";
import { costFromUsage, addUsage } from "../src/cost.js";
import { fileChange, isChanged } from "../src/diff.js";
import { ParsedFile } from "../src/parse.js";
import { languageOf, rulesFor, skipReason } from "../src/rules.js";
import { isRuleId, type RuleId } from "../src/schema.js";
import type { ModelUsage } from "../src/claude.js";
import type { Case, CaseFile } from "../eval/cases.js";
import { isConfigId, runConfig } from "../eval/configs.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (n: string, d?: string) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : d);

const repo = resolve(arg("repo") ?? "");
const out = resolve(arg("out") ?? "");
if (!arg("repo") || !arg("out")) throw new Error("--repo and --out are required");
if (!relative(ROOT, out).startsWith("..")) throw new Error("--out must be outside the mobile-pr-reviewer repository");
const config = arg("config", "C3")!;
if (!isConfigId(config)) throw new Error(`unknown config ${config}`);
const rules = arg("rules", "SW-RETAIN-CYCLE,IAP-TXN-LIFECYCLE")!.split(",").filter(isRuleId) as RuleId[];
const count = Number(arg("count", "30"));
const maxFiles = Number(arg("max-files", "40"));
const maxChars = Number(arg("max-chars", "400000"));

/** Read-only git: the only subcommands this script ever runs. */
const READ_ONLY = new Set(["log", "diff", "show", "rev-parse", "rev-list"]);
function git(args: string[]): string {
  if (!READ_ONLY.has(args[0]!)) throw new Error(`refusing a git command that is not read-only: ${args[0]}`);
  return execFileSync("git", ["-C", repo, "--no-optional-locks", ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
}
const showAt = (rev: string, path: string): string | null => {
  try {
    return git(["show", `${rev}:${path}`]);
  } catch {
    return null;
  }
};

// Candidate commits: first-parent history of the current branch, newest first,
// keeping those that change a source file an in-scope rule applies to.
// --all takes commits from every branch (feature-branch work before it was squashed or merged).
const logArgs = ["log", process.argv.includes("--all") ? "--all" : "--first-parent", "--format=%H%x09%P%x09%cs%x09%s", `-n`, "2000"];
if (arg("since")) logArgs.push(`--since=${arg("since")}`);
if (arg("match")) logArgs.push(`-G${arg("match")}`);
// --commits a,b,c reviews exactly those commits (each against its first parent).
const only = arg("commits")?.split(",").filter(Boolean);
const commits = (only ? only.map((sha) => git(["log", "-1", "--format=%H%x09%P%x09%cs%x09%s", sha]).trim()).join("\n") : git(logArgs))
  .split("\n")
  .filter(Boolean)
  .map((l) => {
    const [sha, parents, date, subject] = l.split("\t");
    return { sha: sha!, parent: parents!.split(" ")[0] ?? "", date: date!, subject: subject ?? "" };
  })
  .filter((c) => c.parent);

const applies = (p: string) => languageOf(p) !== null && skipReason(p, 0) === null && rulesFor(p).some((r) => rules.includes(r));

await mkdir(join(out, "raw"), { recursive: true });
const rows: Record<string, unknown>[] = [];
const total: Record<string, ModelUsage> = {};
let reviewed = 0;
for (const commit of commits) {
  if (reviewed >= count) break;
  const changed = git(["diff", "--name-status", "-M", commit.parent, commit.sha])
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("\t"))
    .filter((p) => !p[0]!.startsWith("D"))
    .map((p) => ({ status: p[0]!, oldPath: p[0]!.startsWith("R") ? p[1]! : p[1]!, path: p[0]!.startsWith("R") ? p[2]! : p[1]! }))
    .filter((f) => applies(f.path));
  if (changed.length === 0) continue;
  const files: CaseFile[] = [];
  let chars = 0;
  let truncated = false;
  for (const f of changed) {
    if (files.length >= maxFiles) {
      truncated = true;
      break;
    }
    const head = showAt(commit.sha, f.path);
    if (head === null || skipReason(f.path, Buffer.byteLength(head)) !== null) continue;
    if (chars + head.length > maxChars) {
      truncated = true;
      continue;
    }
    const base = f.status.startsWith("A") ? null : showAt(commit.parent, f.oldPath);
    const change = fileChange(base, head);
    if (!isChanged(change)) continue;
    const language = languageOf(f.path)!;
    files.push({ path: f.path, base, head, change, language, parsed: await ParsedFile.parse(head, language) });
    chars += head.length;
  }
  if (files.length === 0) continue;
  reviewed++;
  const c = { id: commit.sha.slice(0, 12), set: "dev", meta: { kind: "clean", rule: null, expected: [], lookalikes: [] }, files } as unknown as Case;
  try {
    const { outcome, raw } = await runConfig(config, c, 1, 1, {
      mode: parseAuthMode(process.env.MPR_AUTH_MODE),
      model: process.env.MPR_MODEL || "claude-sonnet-5-5",
      effort: process.env.MPR_EFFORT || "medium",
      maxBudgetUsdPerCall: 2,
      timeoutMs: 600_000,
      rulesDir: join(ROOT, "rules"),
      rules,
      innerConcurrency: 4,
    });
    for (const call of outcome.calls) addUsage(total, call.usage);
    await mkdir(join(out, "raw", c.id), { recursive: true });
    await Promise.all(raw.map((r, i) => writeFile(join(out, "raw", c.id, `call${i + 1}.json`), r)));
    rows.push({ commit: commit.sha, date: commit.date, subject: commit.subject, files: files.length, truncated, outcome });
    console.error(
      `${reviewed}/${count} ${c.id} ${commit.date} files=${files.length}${truncated ? " (truncated)" : ""}: ` +
        (outcome.ok
          ? `${outcome.findings.length} posted, ${outcome.preExisting.length} pre-existing, ${outcome.rejectedByVerifier?.length ?? 0} rejected by verifier`
          : `failed ${outcome.failure}`),
    );
  } catch (e) {
    rows.push({ commit: commit.sha, date: commit.date, subject: commit.subject, error: String(e).slice(0, 300) });
    console.error(`${c.id}: error ${String(e).slice(0, 150)}`);
  }
}
const summary = {
  repo,
  config,
  rules,
  ran_at: new Date().toISOString(),
  commits_reviewed: reviewed,
  posted: rows.reduce((a, r) => a + ((r.outcome as { findings?: unknown[] } | undefined)?.findings?.length ?? 0), 0),
  cost_usd_from_tokens: costFromUsage(total).usd,
};
await writeFile(join(out, `run-${config}.json`), JSON.stringify({ summary, rows }, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
