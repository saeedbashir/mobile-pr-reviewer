import { execFileSync } from "node:child_process";
import { appendFile, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NON_RETRYABLE, type AuthMode, type FailureKind, type Runner } from "./claude.js";
import { costFromUsage, addUsage } from "./cost.js";
import { fileChange, isChanged } from "./diff.js";
import {
  atLeast,
  commentBody,
  fingerprint,
  GitHub,
  LAST_MARKER,
  placementCandidates,
  readFingerprints,
  readLastReviewed,
  SUMMARY_MARKER,
  suppressed,
  type Fetch,
  type PostFile,
} from "./github.js";
import { ParsedFile } from "./parse.js";
import { languageOf, rulesFor, skipReason } from "./rules.js";
import { isRuleId, type ModelFinding, type RuleId } from "./schema.js";
import type { ModelUsage } from "./claude.js";
import type { Case, CaseFile } from "../eval/cases.js";
import { isConfigId, runConfig, type ConfigId } from "../eval/configs.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export interface ActionDeps {
  env: Record<string, string | undefined>;
  fetch?: Fetch;
  runner?: Runner;
  /** Working tree of the checked-out repository. */
  cwd: string;
  log?: (m: string) => void;
}

export interface ActionResult {
  outcome: "skipped" | "reviewed" | "failed";
  posted: number;
  summary: string;
}

/** Files whose purchase code makes them the first to review when a pull request is over the cap. */
const PURCHASE_HINT = /finishTransaction|Transaction\.(updates|unfinished|currentEntitlements)|SKPaymentQueue|react-native-iap|expo-iap|purchaseUpdatedListener/;

function input(env: ActionDeps["env"], name: string, fallback: string): string {
  const v = env[`INPUT_${name.toUpperCase()}`];
  return v === undefined || v === "" ? fallback : v;
}

async function jobSummary(env: ActionDeps["env"], text: string) {
  if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, text + "\n");
}

/**
 * Reviews one pull request. Always resolves: every failure becomes a neutral
 * check and a summary, so the Action can never block a merge (plan section 6).
 */
export async function runAction(deps: ActionDeps): Promise<ActionResult> {
  const { env } = deps;
  const log = deps.log ?? ((m: string) => console.error(m));
  const mode = input(env, "auth_mode", "api-key") as AuthMode;
  const credential = mode === "api-key" ? env.ANTHROPIC_API_KEY : env.CLAUDE_CODE_OAUTH_TOKEN;
  const token = input(env, "github_token", env.GITHUB_TOKEN ?? "");
  const event = env.GITHUB_EVENT_PATH ? (JSON.parse(await readFile(env.GITHUB_EVENT_PATH, "utf8")) as Record<string, unknown>) : {};
  const pr = event.pull_request as
    | { number: number; draft?: boolean; base: { sha: string; repo: { full_name: string } }; head: { sha: string; repo: { full_name: string } | null } }
    | undefined;

  if (!pr) {
    const summary = "mobile-pr-reviewer runs on pull_request events only; nothing to do.";
    await jobSummary(env, summary);
    return { outcome: "skipped", posted: 0, summary };
  }
  // Forks and Dependabot get no secrets and a read-only token (plan section 6).
  const fromFork = pr.head.repo?.full_name !== pr.base.repo.full_name;
  if (!credential || !token || fromFork) {
    const why = fromFork ? "the pull request comes from a fork" : !credential ? `no ${mode === "api-key" ? "ANTHROPIC_API_KEY" : "CLAUDE_CODE_OAUTH_TOKEN"} was provided (forks and Dependabot get no secrets)` : "no GitHub token was provided";
    const summary = `mobile-pr-reviewer skipped this pull request: ${why}. Nothing was reviewed.`;
    await jobSummary(env, summary);
    return { outcome: "skipped", posted: 0, summary };
  }
  if (pr.draft) {
    const summary = "mobile-pr-reviewer skips draft pull requests.";
    await jobSummary(env, summary);
    return { outcome: "skipped", posted: 0, summary };
  }

  const gh = new GitHub(token, pr.base.repo.full_name, deps.fetch);
  const headSha = pr.head.sha;
  const neutral = async (summary: string): Promise<ActionResult> => {
    await jobSummary(env, summary);
    try {
      await gh.checkRun(headSha, "neutral", "Review did not complete", summary);
    } catch (e) {
      log(`could not write the check: ${String(e)}`);
    }
    return { outcome: "failed", posted: 0, summary };
  };

  try {
    const READ_ONLY = new Set(["merge-base", "diff", "show", "cat-file", "rev-parse"]);
    const git = (args: string[]) => {
      if (!READ_ONLY.has(args[0]!)) throw new Error(`refusing git ${args[0]}`);
      return execFileSync("git", ["--no-optional-locks", ...args], { cwd: deps.cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
    };
    const show = (rev: string, path: string) => {
      try {
        return git(["show", `${rev}:${path}`]);
      } catch {
        return null;
      }
    };
    const config = input(env, "config", "C3");
    if (!isConfigId(config)) return neutral(`Unknown configuration ${config}.`);
    const rules = input(env, "rules", "SW-RETAIN-CYCLE,IAP-TXN-LIFECYCLE").split(",").map((r) => r.trim()).filter(isRuleId) as RuleId[];
    const minSeverity = input(env, "min_severity", "low") as "low" | "medium" | "high";
    const cap = Number(input(env, "comment_cap", "10"));
    const maxFiles = Number(input(env, "max_files", "40"));
    const dryRun = input(env, "dry_run", "false") === "true";

    const base = git(["merge-base", pr.base.sha, headSha]).trim();
    const prFiles = git(["diff", "--name-status", "-M", base, headSha])
      .split("\n")
      .filter(Boolean)
      .map((l) => l.split("\t"))
      .filter((p) => !p[0]!.startsWith("D"))
      .map((p) => ({ status: p[0]!, oldPath: p[1]!, path: p[0]!.startsWith("R") ? p[2]! : p[1]! }));

    // Re-review on push: only files changed since the last reviewed commit,
    // unless that commit is gone (force-push) or there is no summary yet.
    const comments = await gh.issueComments(pr.number);
    const last = readLastReviewed(comments.find((c) => c.body.includes(SUMMARY_MARKER))?.body ?? "");
    let sinceLast: Set<string> | null = null;
    if (last) {
      try {
        git(["cat-file", "-e", `${last}^{commit}`]);
        sinceLast = new Set(git(["diff", "--name-only", last, headSha]).split("\n").filter(Boolean));
      } catch {
        sinceLast = null;
      }
    }

    const notReviewed: string[] = [];
    const candidates: { path: string; oldPath: string; status: string; head: string }[] = [];
    for (const f of prFiles) {
      if (!languageOf(f.path) || !rulesFor(f.path).some((r) => rules.includes(r))) continue;
      if (sinceLast && !sinceLast.has(f.path)) continue;
      const head = show(headSha, f.path);
      if (head === null) continue;
      const skip = skipReason(f.path, Buffer.byteLength(head));
      if (skip) {
        notReviewed.push(`${f.path} (${skip})`);
        continue;
      }
      candidates.push({ ...f, head });
    }
    candidates.sort((a, b) => Number(PURCHASE_HINT.test(b.head)) - Number(PURCHASE_HINT.test(a.head)));
    const files: CaseFile[] = [];
    for (const f of candidates) {
      if (files.length >= maxFiles) {
        notReviewed.push(`${f.path} (over the ${maxFiles}-file cap)`);
        continue;
      }
      const baseText = f.status.startsWith("A") ? null : show(base, f.oldPath);
      const change = fileChange(baseText, f.head);
      if (!isChanged(change)) continue;
      const language = languageOf(f.path)!;
      files.push({ path: f.path, base: baseText, head: f.head, change, language, parsed: await ParsedFile.parse(f.head, language) });
    }

    let findings: ModelFinding[] = [];
    let preExisting = 0;
    let partial = false;
    const usage: Record<string, ModelUsage> = {};
    if (files.length) {
      const c = { id: `pr-${pr.number}`, set: "dev", meta: { kind: "clean", rule: null, expected: [], lookalikes: [] }, files } as unknown as Case;
      const { outcome } = await runConfig(config as ConfigId, c, 1, 1, {
        mode,
        model: input(env, "model", "claude-sonnet-5-5"),
        effort: input(env, "effort", "medium"),
        maxBudgetUsdPerCall: Number(input(env, "max_budget_usd_per_call", "1")),
        timeoutMs: Number(input(env, "timeout_ms", "600000")),
        rulesDir: join(ROOT, "rules"),
        rules,
        runner: deps.runner,
        innerConcurrency: 4,
      });
      for (const call of outcome.calls) addUsage(usage, call.usage);
      if (!outcome.ok) {
        // A spent budget keeps nothing from this run (the review is one result);
        // any other failure is an outage. Both are neutral.
        partial = true;
        if (!NON_RETRYABLE.has(outcome.failure as FailureKind)) {
          return neutral(`The review could not complete (${outcome.failure}). Nothing was posted; the check is neutral and does not block merging.`);
        }
      }
      findings = outcome.findings;
      preExisting = outcome.preExisting.length;
    }

    const byPath = new Map(files.map((f) => [f.path, f as PostFile]));
    const already = readFingerprints([...(await gh.reviewCommentBodies(pr.number)), ...comments.map((c) => c.body)]);
    const ready = findings
      .filter((f) => atLeast(f, minSeverity))
      .filter((f) => !suppressed(f, byPath.get(f.file)!))
      .map((f) => ({ f, fp: fingerprint(f, byPath.get(f.file)!) }))
      .filter(({ fp }) => !already.has(fp));
    const toPost = ready.slice(0, cap);
    const folded = ready.slice(cap);

    let posted = 0;
    const inSummary = [...folded];
    if (!dryRun) {
      for (const item of toPost) {
        const file = byPath.get(item.f.file)!;
        const where = await gh.postFindingComment(pr.number, headSha, item.f.file, commentBody(item.f, item.fp), placementCandidates(item.f, file));
        if (where) posted++;
        else inSummary.push(item);
      }
    } else {
      inSummary.push(...toPost);
    }

    const cost = costFromUsage(usage);
    const lines = [
      SUMMARY_MARKER,
      LAST_MARKER(headSha),
      "### mobile-pr-reviewer",
      "",
      `${files.length} file(s) reviewed${sinceLast ? " (changed since the last review)" : ""} with ${config}; ${posted} new comment(s)${dryRun ? " (dry run: nothing posted inline)" : ""}.`,
      preExisting ? `${preExisting} finding(s) in code this pull request did not change were not posted.` : "",
      partial ? "**Partial:** the review stopped at its spend limit; nothing from the stopped call was posted." : "",
      inSummary.length
        ? `\nNot posted inline:\n${inSummary.map(({ f, fp }) => `- ${f.rule_id} at \`${f.file}:${f.line_start}\` <!-- mpr:fp=${fp} -->`).join("\n")}`
        : "",
      notReviewed.length ? `\nNot reviewed:\n${notReviewed.map((n) => `- \`${n}\``).join("\n")}` : "",
      `\n<sub>API-equivalent cost ${cost.usd.toFixed(3)} USD. The check is neutral and never blocks merging.</sub>`,
    ].filter(Boolean);
    const summary = lines.join("\n");
    await gh.upsertSummary(pr.number, summary);
    await gh.checkRun(headSha, findings.length ? "neutral" : "success", `${findings.length} finding(s)`, summary);
    await jobSummary(env, summary);
    return { outcome: "reviewed", posted, summary };
  } catch (e) {
    return neutral(`The review could not complete: ${String(e).slice(0, 300)}. The check is neutral and does not block merging.`);
  }
}
