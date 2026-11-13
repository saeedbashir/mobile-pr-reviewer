import { execFileSync } from "node:child_process";
import { appendFile, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { AuthMode, ModelUsage, Runner } from "./claude.js";
import { addUsage, costFromUsage } from "./cost.js";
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
  outcome: "skipped" | "reviewed" | "partial" | "failed";
  posted: number;
  summary: string;
}

/** Files whose purchase code makes them the first to review when a pull request is over the cap. */
const PURCHASE_HINT = /finishTransaction|Transaction\.(updates|unfinished|currentEntitlements)|SKPaymentQueue|react-native-iap|expo-iap|purchaseUpdatedListener/;

function input(env: ActionDeps["env"], name: string, fallback: string): string {
  const v = env[`INPUT_${name.toUpperCase()}`];
  return v === undefined ? fallback : v;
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
  // Markers are trusted only in comments this identity wrote (anyone can comment on a pull request).
  const bot = input(env, "bot_login", "github-actions[bot]");
  const event = env.GITHUB_EVENT_PATH ? (JSON.parse(await readFile(env.GITHUB_EVENT_PATH, "utf8")) as Record<string, unknown>) : {};
  const pr = event.pull_request as
    | { number: number; draft?: boolean; base: { sha: string; repo: { full_name: string } }; head: { sha: string; repo: { full_name: string } | null } }
    | undefined;

  const skip = async (summary: string): Promise<ActionResult> => {
    await jobSummary(env, summary);
    return { outcome: "skipped", posted: 0, summary };
  };
  if (!pr) return skip("mobile-pr-reviewer runs on pull_request events only; nothing to do.");
  // Forks and Dependabot get no secrets and a read-only token (plan section 6).
  const fromFork = pr.head.repo?.full_name !== pr.base.repo.full_name;
  if (!credential || !token || fromFork) {
    const why = fromFork
      ? "the pull request comes from a fork"
      : !credential
        ? `no ${mode === "api-key" ? "ANTHROPIC_API_KEY" : "CLAUDE_CODE_OAUTH_TOKEN"} was provided (forks and Dependabot get no secrets)`
        : "no GitHub token was provided";
    return skip(`mobile-pr-reviewer skipped this pull request: ${why}. Nothing was reviewed.`);
  }
  if (pr.draft) return skip("mobile-pr-reviewer skips draft pull requests.");
  // Plan section 2: a rule without 20 labelled real findings ships switched off.
  // No rule has that yet, so every rule must be enabled explicitly.
  const rules = input(env, "rules", "")
    .split(",")
    .map((r) => r.trim())
    .filter(isRuleId) as RuleId[];
  if (!rules.length) {
    return skip("mobile-pr-reviewer has no rules enabled. Every rule is off by default until it has real-world evidence; list the ones you want in the `rules` input.");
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
    // Default from the decision rule on the development set (README); change with `config`.
    const config = input(env, "config", "B1");
    if (!isConfigId(config)) return neutral(`Unknown configuration ${config}.`);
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

    // Re-review on push: only files changed since the last fully reviewed commit,
    // unless that commit is gone (force-push) or there is no summary of ours yet.
    const ours = (await gh.issueComments(pr.number)).filter((c) => c.login === bot);
    const previousSummary = ours.find((c) => c.body.includes(SUMMARY_MARKER))?.body ?? "";
    const last = readLastReviewed(previousSummary);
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
    let overCap = false;
    const candidates: { path: string; oldPath: string; status: string; head: string }[] = [];
    for (const f of prFiles) {
      if (!languageOf(f.path) || !rulesFor(f.path).some((r) => rules.includes(r))) continue;
      if (sinceLast && !sinceLast.has(f.path)) continue;
      const head = show(headSha, f.path);
      if (head === null) continue;
      const why = skipReason(f.path, Buffer.byteLength(head));
      if (why) {
        notReviewed.push(`${f.path} (${why})`);
        continue;
      }
      candidates.push({ ...f, head });
    }
    candidates.sort((a, b) => Number(PURCHASE_HINT.test(b.head)) - Number(PURCHASE_HINT.test(a.head)));
    const files: CaseFile[] = [];
    for (const f of candidates) {
      if (files.length >= maxFiles) {
        notReviewed.push(`${f.path} (over the ${maxFiles}-file cap)`);
        overCap = true;
        continue;
      }
      const baseText = f.status.startsWith("A") ? null : show(base, f.oldPath);
      const change = fileChange(baseText, f.head);
      if (!isChanged(change)) continue;
      const language = languageOf(f.path)!;
      files.push({ path: f.path, base: baseText, head: f.head, change, language, parsed: await ParsedFile.parse(f.head, language) });
    }

    if (files.length === 0 && sinceLast) {
      // Nothing new to review. Keep the earlier summary as it is, and keep the check
      // neutral, since earlier findings may still stand.
      const summary = "mobile-pr-reviewer: no source changes since the last review. The earlier summary still applies.";
      await gh.checkRun(headSha, "neutral", "No new changes to review", summary);
      await jobSummary(env, summary);
      return { outcome: "reviewed", posted: 0, summary };
    }

    const byPath = new Map(files.map((f) => [f.path, f as PostFile]));
    // Deduplication state lives only in our own inline comments (plan section 4).
    const ourInline = (await gh.reviewComments(pr.number)).filter((c) => c.login === bot);
    const already = readFingerprints(ourInline.map((c) => c.body));
    // Every fingerprint this run saw again, posted or not, to tell which earlier findings are gone.
    const detected = new Set<string>();
    const note = (fs: ModelFinding[]) => {
      for (const f of fs) {
        const file = byPath.get(f.file);
        if (file) detected.add(fingerprint(f, file));
      }
    };
    const keep = (f: ModelFinding) => {
      const file = byPath.get(f.file);
      return !!file && atLeast(f, minSeverity) && !suppressed(f, file) && !already.has(fingerprint(f, file));
    };

    let findings: ModelFinding[] = [];
    let preExisting = 0;
    let partialReason = "";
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
        tokenBudget: { limit: Number(input(env, "max_run_tokens", "1000000")), used: 0 },
        // Filter and deduplicate before verification, so nothing is paid for and then discarded.
        beforeVerify: (fs) => {
          note(fs);
          return fs.filter(keep);
        },
      });
      for (const call of outcome.calls) addUsage(usage, call.usage);
      if (!outcome.ok) {
        if (outcome.failure === "budget-exceeded" || outcome.failure === "token-budget") {
          partialReason = "the review stopped at its spend limit before any result came back";
        } else {
          return neutral(`The review could not complete (${outcome.failure}). Nothing was posted; the check is neutral and does not block merging.`);
        }
      }
      if (outcome.partial) {
        const parts = [];
        if (outcome.partial.failedFiles.length) parts.push(`${outcome.partial.failedFiles.length} file(s) could not be reviewed`);
        if (outcome.partial.verifierFailures) parts.push(`${outcome.partial.verifierFailures} finding(s) could not be verified and were not posted`);
        if (outcome.partial.budgetExhausted) parts.push("the token budget ran out");
        partialReason = parts.join("; ");
        for (const f of outcome.partial.failedFiles) notReviewed.push(`${f} (the review call failed)`);
      }
      findings = outcome.findings.filter(keep);
      preExisting = outcome.preExisting.length;
      note(outcome.preExisting);
      for (const f of outcome.partial?.failedFiles ?? []) byPath.delete(f);
    }

    const ready = findings.map((f) => ({ f, fp: fingerprint(f, byPath.get(f.file)!) }));
    const toPost = dryRun ? [] : ready.slice(0, cap);
    const inSummary = dryRun ? [...ready] : ready.slice(cap);
    let posted = 0;
    for (const item of toPost) {
      const where = await gh.postFindingComment(pr.number, headSha, item.f.file, commentBody(item.f, item.fp), placementCandidates(item.f, byPath.get(item.f.file)!));
      if (where) posted++;
      else inSummary.push(item);
    }

    // Move the last-reviewed marker only when every file was reviewed in full;
    // otherwise keep the previous one, so the next push reviews what was missed.
    const complete = !partialReason && !overCap;
    const marker = complete ? LAST_MARKER(headSha) : last && sinceLast ? LAST_MARKER(last) : "";
    // Plan section 4: list earlier findings no longer detected. Only files this
    // run reviewed in full count; their threads are not resolved automatically.
    const gone = ourInline
      .filter((c) => byPath.has(c.path) && !partialReason.includes("token budget"))
      .map((c) => ({ path: c.path, fp: c.body.match(/<!-- mpr:fp=([0-9a-f]{16}) -->/)?.[1], rule: c.body.match(/\*\*([A-Z][A-Z0-9-]+)\*\*/)?.[1] ?? "a finding" }))
      .filter((c) => c.fp && !detected.has(c.fp));
    const cost = costFromUsage(usage);
    const summary = [
      SUMMARY_MARKER,
      marker,
      "### mobile-pr-reviewer",
      "",
      `${files.length} file(s) reviewed${sinceLast ? " (changed since the last review)" : ""} with ${config}; ${posted} new comment(s)${dryRun ? " (dry run: nothing posted inline)" : ""}.`,
      preExisting ? `${preExisting} finding(s) in code this pull request did not change were not posted.` : "",
      partialReason ? `**Partial:** ${partialReason}. The next push reviews the missed files again.` : "",
      // No fingerprints here: the summary holds no deduplication state.
      inSummary.length ? `\nNot posted inline:\n${inSummary.map(({ f }) => `- ${f.rule_id} at \`${f.file}:${f.line_start}\``).join("\n")}` : "",
      notReviewed.length ? `\nNot reviewed:\n${notReviewed.map((n) => `- \`${n}\``).join("\n")}` : "",
      gone.length
        ? `\nEarlier findings no longer detected (their comments are left open for a person to resolve):\n${gone.map((g) => `- ${g.rule} in \`${g.path}\``).join("\n")}`
        : "",
      `\n<sub>API-equivalent cost ${cost.usd.toFixed(3)} USD. The check is neutral and never blocks merging.</sub>`,
    ]
      .filter(Boolean)
      .join("\n");
    await gh.upsertSummary(pr.number, summary, bot);
    const clean = complete && findings.length === 0 && inSummary.length === 0;
    await gh.checkRun(headSha, clean ? "success" : "neutral", partialReason ? "Partial review" : `${findings.length} finding(s)`, summary);
    await jobSummary(env, summary);
    return { outcome: partialReason ? "partial" : "reviewed", posted, summary };
  } catch (e) {
    return neutral(`The review could not complete: ${String(e).slice(0, 300)}. The check is neutral and does not block merging.`);
  }
}
