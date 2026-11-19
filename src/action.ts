import { execFileSync } from "node:child_process";
import { appendFile, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseAuthMode, type AuthMode, type ModelUsage, type Runner } from "./claude.js";
import { addUsage, costFromUsage } from "./cost.js";
import { fileChange, isChanged, parseNameStatusZ } from "./diff.js";
import {
  atLeast,
  commentBody,
  fingerprint,
  GitHub,
  GONE_MARKER,
  LAST_MARKER,
  PENDING_MARKER,
  readGone,
  placementCandidates,
  readFingerprints,
  readGroupFiles,
  readLastReviewed,
  readPending,
  groupBySameRule,
  shownPath,
  SUMMARY_MARKER,
  suppressed,
  type Fetch,
  type PostFile,
} from "./github.js";
import { ParsedFile } from "./parse.js";
import { languageOf, RULES, rulesFor, skipReason, VERSION_1_RULES } from "./rules.js";
import type { ModelFinding, RuleId } from "./schema.js";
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
/** A summary section, capped so a huge pull request cannot exceed GitHub's comment size. */
function section(title: string, items: string[], max = 50): string {
  if (!items.length) return "";
  const shown = items.slice(0, max).map((i) => `- ${i}`);
  if (items.length > max) shown.push(`- …and ${items.length - max} more`);
  return `\n${title}:\n${shown.join("\n")}`;
}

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
  let mode: AuthMode;
  try {
    mode = parseAuthMode(input(env, "auth_mode", "api-key"));
  } catch {
    const summary = `mobile-pr-reviewer: invalid input auth_mode "${input(env, "auth_mode", "")}"; it must be api-key or subscription. Nothing was reviewed.`;
    await jobSummary(env, summary);
    return { outcome: "skipped", posted: 0, summary };
  }
  const credential = mode === "api-key" ? env.ANTHROPIC_API_KEY : env.CLAUDE_CODE_OAUTH_TOKEN;
  const token = input(env, "github_token", env.GITHUB_TOKEN ?? "");
  // Markers are trusted only in comments this identity wrote (anyone can comment on a pull request).
  const bot = input(env, "bot_login", "github-actions[bot]");
  let event: Record<string, unknown> = {};
  try {
    if (env.GITHUB_EVENT_PATH) event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, "utf8")) as Record<string, unknown>;
  } catch (e) {
    const summary = `mobile-pr-reviewer could not read the event file (${String(e).slice(0, 200)}). Nothing was reviewed.`;
    await jobSummary(env, summary);
    return { outcome: "skipped", posted: 0, summary };
  }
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
  const requested = input(env, "rules", "")
    .split(",")
    .map((r) => r.trim())
    .filter(Boolean);
  const unknown = requested.filter((r) => !(VERSION_1_RULES as string[]).includes(r));
  if (unknown.length) {
    const why = unknown.map((r) => (r in RULES ? `${r} (not in version 1: deferred or still in development)` : `${r} (not a rule)`)).join(", ");
    return skip(`mobile-pr-reviewer: invalid input rules: ${why}. Version 1 rules are ${VERSION_1_RULES.join(", ")}. Nothing was reviewed.`);
  }
  const rules = requested as RuleId[];
  if (!rules.length) {
    return skip("mobile-pr-reviewer has no rules enabled. Every rule is off by default until it has real-world evidence; list the ones you want in the `rules` input.");
  }

  const gh = new GitHub(token, pr.base.repo.full_name, deps.fetch);
  const headSha = pr.head.sha;
  /** Writes the check; a failure here is logged, never turned into a failed review. */
  const safeCheck = async (conclusion: "success" | "neutral", title: string, summary: string) => {
    try {
      await gh.checkRun(headSha, conclusion, title, summary);
    } catch (e) {
      log(`could not write the check: ${String(e)}`);
      await jobSummary(env, `Note: the check could not be written (${String(e).slice(0, 200)}). The review itself completed.`);
    }
  };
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
    if (!isConfigId(config)) return neutral(`Invalid input: config "${config}" is not one of B0, B1, C1, B1V, C2, C3.`);
    const minSeverity = input(env, "min_severity", "low");
    if (minSeverity !== "low" && minSeverity !== "medium" && minSeverity !== "high") {
      return neutral(`Invalid input: min_severity "${minSeverity}" must be low, medium or high.`);
    }
    // Numeric inputs are validated: a typo must not silently remove a limit.
    const count = (name: string, fallback: string): number | string => {
      const raw = input(env, name, fallback).trim();
      return /^\d+$/.test(raw) ? Number(raw) : `Invalid input: ${name} "${raw}" must be a whole number.`;
    };
    const numbers = {
      cap: count("comment_cap", "10"),
      groupAt: count("group_threshold", "3"),
      maxFiles: count("max_files", "40"),
      maxRunTokens: count("max_run_tokens", "1000000"),
      timeoutMs: count("timeout_ms", "600000"),
    };
    const bad = Object.values(numbers).find((v) => typeof v === "string");
    if (typeof bad === "string") return neutral(bad);
    const { cap, groupAt, maxFiles, maxRunTokens, timeoutMs } = numbers as Record<keyof typeof numbers, number>;
    if (timeoutMs < 1) return neutral("Invalid input: timeout_ms must be at least 1.");
    // 0 would review nothing, and the next push would then report "no source changes".
    if (maxFiles < 1) return neutral("Invalid input: max_files must be at least 1.");
    const budgetPerCall = Number(input(env, "max_budget_usd_per_call", "10"));
    if (!Number.isFinite(budgetPerCall) || budgetPerCall <= 0) return neutral("Invalid input: max_budget_usd_per_call must be a positive number.");
    // Exactly "true" or "false": a dry run misread as a real one would post comments.
    const dryRunInput = input(env, "dry_run", "false").trim();
    if (dryRunInput !== "true" && dryRunInput !== "false") return neutral(`Invalid input: dry_run "${dryRunInput}" must be true or false.`);
    const dryRun = dryRunInput === "true";

    const base = git(["merge-base", pr.base.sha, headSha]).trim();
    // -z: paths exactly as stored, not quoted or escaped (non-ASCII names, tabs in names).
    const prFiles = parseNameStatusZ(git(["diff", "--name-status", "-z", "-M", base, headSha]));

    // Re-review on push: files changed since the last review, plus files the last
    // review left pending (over the cap, failed, or with findings held back). If
    // the last-reviewed commit is gone (force-push), or there is no summary of
    // ours yet, everything is reviewed.
    const ours = (await gh.issueComments(pr.number)).filter((c) => c.login === bot);
    const previousSummary = ours.find((c) => c.body.startsWith(SUMMARY_MARKER))?.body ?? "";
    const last = readLastReviewed(previousSummary);
    const carried = new Set(readPending(previousSummary));
    // Earlier findings already known to be gone: they stay listed, and do not count as standing.
    const knownGone = new Map(readGone(previousSummary).map((g) => [g.fp, g]));
    let sinceLast: Set<string> | null = null;
    if (last) {
      try {
        git(["cat-file", "-e", `${last}^{commit}`]);
        sinceLast = new Set(git(["diff", "--name-only", "-z", last, headSha]).split("\0").filter(Boolean));
      } catch {
        sinceLast = null;
      }
    }

    // Our earlier inline comments: the deduplication state (plan section 4).
    const ourInline = (await gh.reviewComments(pr.number)).filter((c) => c.login === bot);
    const fpOf = (body: string) => body.match(/<!-- mpr:fp=([0-9a-f]{16}) -->/)?.[1];
    const already = readFingerprints(ourInline.map((c) => c.body));
    // A grouped comment stands for findings in several files. When one of them is reviewed
    // again, so are the others, so the comment is judged on all its findings at once.
    const companions = new Set<string>();
    if (sinceLast) {
      for (const c of ourInline) {
        const paths = [c.path, ...readGroupFiles(c.body)];
        if (paths.length > 1 && paths.some((p) => sinceLast!.has(p) || carried.has(p))) paths.forEach((p) => companions.add(p));
      }
    }

    const notReviewed: string[] = [];
    const pending = new Set<string>();
    const candidates: { path: string; oldPath: string; status: string; head: string }[] = [];
    for (const f of prFiles) {
      if (!languageOf(f.path) || !rulesFor(f.path).some((r) => rules.includes(r))) continue;
      if (sinceLast && !sinceLast.has(f.path) && !carried.has(f.path) && !companions.has(f.path)) continue;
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
        notReviewed.push(`${f.path} (over the ${maxFiles}-file cap; reviewed on a later push)`);
        pending.add(f.path);
        continue;
      }
      const baseText = f.status.startsWith("A") ? null : show(base, f.oldPath);
      const change = fileChange(baseText, f.head);
      if (!isChanged(change)) continue;
      const language = languageOf(f.path)!;
      files.push({ path: f.path, base: baseText, head: f.head, change, language, parsed: await ParsedFile.parse(f.head, language) });
    }

    if (files.length === 0 && sinceLast) {
      // Nothing new to review. Keep the earlier summary as it is; the check is
      // neutral if any earlier comment of ours may still stand.
      const summary = "mobile-pr-reviewer: no source changes since the last review. The earlier summary still applies.";
      const stillStanding = ourInline.some((c) => fpOf(c.body) && !knownGone.has(fpOf(c.body)!));
      await safeCheck(stillStanding || carried.size ? "neutral" : "success", "No new changes to review", summary);
      await jobSummary(env, summary);
      return { outcome: "reviewed", posted: 0, summary };
    }

    const byPath = new Map(files.map((f) => [f.path, f as PostFile]));
    const keep = (f: ModelFinding) => {
      const file = byPath.get(f.file);
      return !!file && atLeast(f, minSeverity) && !suppressed(f, file) && !already.has(fingerprint(f, file));
    };
    // Every fingerprint this run saw again, posted or not, to tell which earlier findings are gone.
    const detected = new Set<string>();
    const note = (fs: ModelFinding[]) => {
      for (const f of fs) {
        const file = byPath.get(f.file);
        if (file) detected.add(fingerprint(f, file));
      }
    };

    let findings: ModelFinding[] = [];
    let preExisting = 0;
    let partialReason = "";
    let reviewedInFull = new Set(files.map((f) => f.path));
    const usage: Record<string, ModelUsage> = {};
    if (files.length) {
      const c = { id: `pr-${pr.number}`, set: "dev", meta: { kind: "clean", rule: null, expected: [], lookalikes: [] }, files } as unknown as Case;
      const { outcome } = await runConfig(config as ConfigId, c, 1, 1, {
        mode,
        model: input(env, "model", "claude-sonnet-5-5"),
        effort: input(env, "effort", "medium"),
        maxBudgetUsdPerCall: budgetPerCall,
        timeoutMs,
        rulesDir: join(ROOT, "rules"),
        rules,
        runner: deps.runner,
        innerConcurrency: 4,
        tokenBudget: { limit: maxRunTokens, used: 0 },
        keepPartial: true,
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
          reviewedInFull = new Set();
          for (const f of files) pending.add(f.path);
        } else {
          return neutral(`The review could not complete (${outcome.failure}). Nothing was posted; the check is neutral and does not block merging.`);
        }
      } else {
        if (outcome.partial) {
          const parts = [];
          if (outcome.partial.failedFiles.length) parts.push(`${outcome.partial.failedFiles.length} file(s) could not be reviewed`);
          if (outcome.partial.verifierFailures) parts.push(`${outcome.partial.verifierFailures} finding(s) could not be verified and were not posted`);
          if (outcome.partial.budgetExhausted) parts.push("the token budget ran out");
          partialReason = parts.join("; ");
          for (const f of outcome.partial.failedFiles) {
            notReviewed.push(`${f} (the review call failed; reviewed again on the next push)`);
            pending.add(f);
            reviewedInFull.delete(f);
          }
          if (outcome.partial.verifierFailures) {
            // Which finding failed verification is not tracked per file, so every reviewed file is reviewed again.
            for (const f of files) pending.add(f.path);
            reviewedInFull = new Set();
          }
        }
        findings = outcome.findings.filter(keep);
        preExisting = outcome.preExisting.length;
        note(outcome.preExisting);
      }
    }

    // One comment per fingerprint, also within a run.
    const seen = new Set<string>();
    const ready = findings
      .map((f) => ({ f, fp: fingerprint(f, byPath.get(f.file)!) }))
      .filter(({ fp }) => (seen.has(fp) ? false : (seen.add(fp), true)));
    // A rule that fires group_threshold times or more in one run gets one comment, on its most
    // severe finding, listing the rest: a repeated pattern is one thing to fix, not a dozen threads.
    const { units, members } = groupBySameRule(ready, groupAt);
    type Item = (typeof ready)[number];
    const withMembers = (items: Item[]) => items.flatMap((i) => [i, ...(members.get(i) ?? [])]);
    const toPost = dryRun ? [] : units.slice(0, cap);
    const inSummary = dryRun ? [...ready] : withMembers(units.slice(cap));
    let posted = 0;
    let grouped = 0;
    for (const item of toPost) {
      const also = (members.get(item) ?? []).map((m) => ({ file: m.f.file, line: m.f.line_start, fp: m.fp }));
      const body = commentBody(item.f, item.fp, undefined, also);
      // A comment that cannot be posted goes to the summary; it does not throw away the rest of the review.
      let where: Awaited<ReturnType<typeof gh.postFindingComment>> = null;
      try {
        where = await gh.postFindingComment(pr.number, headSha, item.f.file, body, placementCandidates(item.f, byPath.get(item.f.file)!));
      } catch (e) {
        log(`could not post a comment on ${item.f.file}: ${String(e).slice(0, 200)}`);
      }
      if (where) {
        posted++;
        grouped += also.length;
      } else inSummary.push(...withMembers([item]));
    }
    // Files with findings held back are reviewed again next time, so the findings are not lost.
    // Not in a dry run, and not with a cap of 0: those would pay to review the same files on every push.
    if (!dryRun && cap > 0) for (const { f } of inSummary) pending.add(f.file);

    // Plan section 4: earlier findings no longer detected. Only files this run
    // reviewed in full count; their threads are not resolved automatically.
    // Carried entries whose comment no longer exists (a person deleted it) are dropped.
    const ourFps = readFingerprints(ourInline.map((c) => c.body));
    const gone = new Map([...knownGone].filter(([fp]) => ourFps.has(fp)));
    for (const c of ourInline) {
      const fp = fpOf(c.body);
      if (!fp) continue;
      // Seen again, or (for a grouped comment) any finding it stands for seen again: it stands.
      if ([...readFingerprints([c.body])].some((x) => detected.has(x))) gone.delete(fp);
      // Gone only if every file it stands for was reviewed in full: a grouped comment whose
      // other findings are in files this run did not review may still stand for them.
      else if ([c.path, ...readGroupFiles(c.body)].every((p) => reviewedInFull.has(p))) gone.set(fp, { fp, path: c.path, rule: c.body.match(/\*\*([A-Z][A-Z0-9-]+)\*\*/)?.[1] ?? "a finding" });
    }
    // Earlier comments that may still stand: not known to be gone.
    const standing = ourInline.filter((c) => fpOf(c.body) && !gone.has(fpOf(c.body)!));

    // The last-reviewed commit moves to the head unless the whole review failed.
    // Pending holds only files that are still reviewable and were not finished:
    // a carried file that is now out of scope or skipped is dropped, not kept forever.
    const moved = !(partialReason && reviewedInFull.size === 0 && files.length > 0);
    const marker = moved ? LAST_MARKER(headSha) : last && sinceLast ? LAST_MARKER(last) : "";
    const clean = !partialReason && pending.size === 0 && ready.length === 0 && standing.length === 0;
    const conclusion = clean ? "success" : "neutral";
    const cost = costFromUsage(usage);
    const summary = [
      SUMMARY_MARKER,
      marker,
      PENDING_MARKER([...pending].sort()),
      GONE_MARKER([...gone.values()]),
      "### mobile-pr-reviewer",
      "",
      `${files.length} file(s) reviewed${sinceLast ? " (changed since the last review, or left pending by it)" : ""} with ${config}; ${posted} new comment(s)${grouped ? `, covering ${posted + grouped} findings: repeated findings of one rule share a comment` : ""}${dryRun ? " (dry run: nothing posted inline)" : ""}.`,
      preExisting ? `${preExisting} finding(s) in code this pull request did not change were not posted.` : "",
      partialReason ? `**Partial:** ${partialReason}. Those files are reviewed again on the next push.` : "",
      section("Not posted inline", inSummary.map(({ f }) => `${f.rule_id} at \`${shownPath(f.file)}:${f.line_start}\``)),
      section("Not reviewed", notReviewed.map((n) => `\`${shownPath(n)}\``)),
      section(
        "Earlier findings no longer detected (their comments are left open for a person to resolve)",
        [...gone.values()].map((g) => `${g.rule} in \`${shownPath(g.path)}\``),
      ),
      `\n<sub>API-equivalent cost ${cost.usd.toFixed(3)} USD. The check is ${conclusion === "success" ? "green: nothing to report" : "neutral"}; it never blocks merging.</sub>`,
    ]
      .filter(Boolean)
      .join("\n");
    const author = await gh.upsertSummary(pr.number, summary.slice(0, 65_000), bot);
    let title = partialReason ? "Partial review" : `${ready.length} finding(s)`;
    if (author && author !== bot) {
      // Markers are trusted only from `bot_login`. With the wrong login every run
      // would duplicate the summary and comments, so say so where people look:
      // in the summary itself, the check title, the log and the job summary.
      const warning = `**Set the Action's \`bot_login\` input to \`${author}\`.** Comments are posted as \`${author}\` but \`bot_login\` is \`${bot}\`, so the next run will not recognise them and will repeat them.`;
      log(warning);
      await jobSummary(env, warning);
      await gh.upsertSummary(pr.number, `${summary}\n\n${warning}`.slice(0, 65_000), author);
      title = `bot_login is wrong: set it to ${author}`;
    }
    await safeCheck(author && author !== bot ? "neutral" : conclusion, title, summary);
    await jobSummary(env, summary);
    return { outcome: partialReason ? "partial" : "reviewed", posted, summary };
  } catch (e) {
    return neutral(`The review could not complete: ${String(e).slice(0, 300)}. The check is neutral and does not block merging.`);
  }
}
