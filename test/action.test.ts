import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runAction } from "../src/action.js";
import type { Runner } from "../src/claude.js";
import { fileChange } from "../src/diff.js";
import {
  commentBody,
  groupBySameRule,
  readLastReviewed,
  readPending,
  fingerprint,
  placementCandidates,
  readFingerprints,
  redactSecrets,
  rightSideLines,
  sanitise,
  suppressed,
  type Fetch,
} from "../src/github.js";
import { ParsedFile } from "../src/parse.js";
import { VERSION_1_RULES } from "../src/rules.js";
import { RULE_IDS } from "../src/schema.js";

// A throwaway repository in a temp folder. Fixture code only.
const BASE = `final class Model {
    private var handler: (() -> Void)?
    func bind() {
    }
    func refresh() {
    }
}
`;
const HEAD = `final class Model {
    private var handler: (() -> Void)?
    func bind() {
        handler = {
            self.refresh()
        }
    }
    func refresh() {
    }
}
`;

const finding = (over: object = {}) => ({
  rule_id: "SW-RETAIN-CYCLE",
  rule_detail: null,
  severity: "high",
  file: "App/Model.swift",
  line_start: 4,
  line_end: 6,
  detected_pattern: "stored-closure-strong-self",
  evidence: "handler = {\n            self.refresh()",
  explanation: "The stored closure captures self strongly. See https://example.com and ping @someone.",
  suggested_fix: "Capture [weak self].\n```suggestion\nhandler = { [weak self] in self?.refresh() }\n```",
  ...over,
});

const init = JSON.stringify({ type: "system", subtype: "init", apiKeySource: "none" }) + "\n";
const ok = (structured: object) => ({
  exitCode: 0,
  stdout: init + JSON.stringify({ type: "result", subtype: "success", is_error: false, structured_output: structured, modelUsage: {} }),
  stderr: "",
  timedOut: false,
});
const reviewer = (findings: object[]): Runner => async (_args, stdin) =>
  stdin.includes("Finding to check:") ? ok({ confirmed: true, evidence: "self.refresh()\nhandler = {", reason: "r" }) : ok({ findings });

const BOT = "github-actions[bot]";
type Comment = { id?: number; body: string; user: { login: string }; path?: string };

/** An in-memory GitHub that records every call and who wrote each comment. */
function fakeGitHub(opts: { review?: Comment[]; issue?: Comment[]; rejectRight?: boolean; login?: string; checkStatus?: number } = {}) {
  const author = opts.login ?? BOT;
  const calls: { method: string; path: string; body?: Record<string, unknown> }[] = [];
  const review = [...(opts.review ?? [])];
  const issue = [...(opts.issue ?? [])];
  const fetchImpl: Fetch = async (url, init) => {
    const path = url.replace("https://api.github.com", "").replace(/[?&]per_page=100&page=\d+/, "");
    const body = init.body ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
    calls.push({ method: init.method, path, body });
    const res = (status: number, data: unknown) => ({ status, json: async () => data, text: async () => JSON.stringify(data) });
    if (init.method === "GET" && path.endsWith("/pulls/7/comments")) return res(200, review);
    if (init.method === "GET" && path.endsWith("/issues/7/comments")) return res(200, issue);
    if (init.method === "POST" && path.endsWith("/pulls/7/comments")) {
      if (opts.rejectRight && body?.side === "RIGHT") return res(422, { message: "line not in diff" });
      review.push({ body: String(body?.body), user: { login: author }, path: String(body?.path) } as Comment);
      return res(201, {});
    }
    if (init.method === "POST" && path.endsWith("/issues/7/comments")) {
      issue.push({ id: 99, body: String(body?.body), user: { login: author } });
      return res(201, { user: { login: author } });
    }
    if (init.method === "PATCH") {
      const c = issue.find((x) => x.id === Number(path.split("/").pop()));
      if (!c || c.user.login !== author) return res(403, { message: "not yours" });
      c.body = String(body?.body);
      return res(200, { user: { login: author } });
    }
    if (init.method === "POST" && path.endsWith("/check-runs")) return res(opts.checkStatus ?? 201, {});
    return res(404, {});
  };
  return { fetchImpl, calls, review, issue };
}

/** The same conversation, with the last-reviewed commit made stale so the next run is a full review. */
const staleCopy = (gh: ReturnType<typeof fakeGitHub>) =>
  fakeGitHub({ review: gh.review, issue: gh.issue.map((c) => ({ ...c, body: c.body.replace(/mpr:last=[0-9a-f]+/, "mpr:last=0000000") })) });
const check = (gh: ReturnType<typeof fakeGitHub>) => gh.calls.find((c) => c.path.endsWith("/check-runs"))!.body;
const run = async (gh: ReturnType<typeof fakeGitHub>, runner: Runner, over: Record<string, string | undefined> = {}) =>
  runAction({ env: await env(over), cwd: repo, fetch: gh.fetchImpl, runner, log: () => {} });

let repo: string;
let baseSha: string;
let headSha: string;
const git = (args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();

beforeAll(async () => {
  repo = await mkdtemp(join(tmpdir(), "mpr-action-"));
  git(["init", "-q", "-b", "main"]);
  git(["config", "user.email", "t@example.com"]);
  git(["config", "user.name", "t"]);
  await mkdir(join(repo, "App"));
  await writeFile(join(repo, "App/Model.swift"), BASE);
  git(["add", "."]);
  git(["commit", "-qm", "base"]);
  baseSha = git(["rev-parse", "HEAD"]);
  await writeFile(join(repo, "App/Model.swift"), HEAD);
  git(["commit", "-qam", "head"]);
  headSha = git(["rev-parse", "HEAD"]);
});
afterAll(() => rm(repo, { recursive: true, force: true }));

async function env(over: Record<string, string | undefined> = {}, event: object = {}) {
  const eventPath = join(repo, "..", `event-${Math.random().toString(36).slice(2)}.json`);
  const summaryPath = join(repo, "..", `summary-${Math.random().toString(36).slice(2)}.md`);
  await writeFile(
    eventPath,
    JSON.stringify({
      pull_request: { number: 7, base: { sha: baseSha, repo: { full_name: "o/r" } }, head: { sha: headSha, repo: { full_name: "o/r" } }, ...event },
    }),
  );
  return {
    GITHUB_EVENT_PATH: eventPath,
    GITHUB_STEP_SUMMARY: summaryPath,
    INPUT_AUTH_MODE: "subscription",
    CLAUDE_CODE_OAUTH_TOKEN: "oauth",
    INPUT_GITHUB_TOKEN: "ghs_token",
    INPUT_CONFIG: "C3",
    INPUT_RULES: "SW-RETAIN-CYCLE",
    PATH: process.env.PATH,
    ...over,
  };
}

describe("action: entry point", () => {
  it("starts from the Action's own folder, as action.yml runs it, with the workspace elsewhere", () => {
    const out = execFileSync(process.execPath, ["--import", "tsx", "src/action-main.ts"], {
      cwd: join(__dirname, ".."),
      env: { PATH: process.env.PATH, GITHUB_WORKSPACE: tmpdir() },
      encoding: "utf8",
    });
    expect(out).toMatch(/pull_request events only/);
  });
});

describe("action: when it must not review", () => {
  it("skips a fork with a job summary and no GitHub calls", async () => {
    const gh = fakeGitHub();
    const e = await env({}, { head: { sha: "x", repo: { full_name: "someone/fork" } } });
    const r = await runAction({ env: e, cwd: repo, fetch: gh.fetchImpl, runner: reviewer([finding()]), log: () => {} });
    expect(r.outcome).toBe("skipped");
    expect(gh.calls).toHaveLength(0);
    expect(await readFile(e.GITHUB_STEP_SUMMARY!, "utf8")).toMatch(/fork/);
  });

  it("skips when the credential is missing (Dependabot, secrets withheld)", async () => {
    const gh = fakeGitHub();
    const r = await run(gh, reviewer([finding()]), { CLAUDE_CODE_OAUTH_TOKEN: undefined });
    expect(r.outcome).toBe("skipped");
    expect(r.summary).toMatch(/CLAUDE_CODE_OAUTH_TOKEN/);
    expect(gh.calls).toHaveLength(0);
  });

  it("does nothing until rules are enabled (plan section 2)", async () => {
    const gh = fakeGitHub();
    const r = await run(gh, reviewer([finding()]), { INPUT_RULES: undefined });
    expect(r.outcome).toBe("skipped");
    expect(r.summary).toMatch(/off by default/);
    expect(gh.calls).toHaveLength(0);
  });
});

describe("action: a review", () => {
  it("posts one sanitised comment with a fingerprint, writes the summary with the reviewed commit, and a neutral check", async () => {
    const gh = fakeGitHub();
    const r = await run(gh, reviewer([finding()]));
    expect(r.outcome).toBe("reviewed");
    expect(r.posted).toBe(1);
    const comment = gh.calls.find((c) => c.method === "POST" && c.path.endsWith("/pulls/7/comments"))!;
    expect(comment.body).toMatchObject({ path: "App/Model.swift", line: 4, side: "RIGHT", commit_id: headSha });
    const text = String(comment.body!.body);
    expect(text).toMatch(/<!-- mpr:fp=[0-9a-f]{16} -->/);
    expect(text).not.toMatch(/https:\/\//);
    expect(text).not.toMatch(/```suggestion/);
    expect(text).not.toMatch(/(^|\s)@someone/);
    const summary = String(gh.calls.find((c) => c.method === "POST" && c.path.endsWith("/issues/7/comments"))!.body!.body);
    expect(summary).toContain(`<!-- mpr:last=${headSha} -->`);
    expect(summary).not.toMatch(/mpr:fp=/);
    expect(check(gh)).toMatchObject({ conclusion: "neutral", head_sha: headSha });
  });

  it("does not post the same finding twice, and does not pay to verify it again", async () => {
    const gh = fakeGitHub();
    await run(gh, reviewer([finding()]));
    const again = staleCopy(gh);
    let verifierCalls = 0;
    const counting: Runner = async (a, stdin, o) => {
      if (stdin.includes("Finding to check:")) verifierCalls++;
      return reviewer([finding()])(a, stdin, o);
    };
    const r = await run(again, counting);
    expect(r.posted).toBe(0);
    expect(verifierCalls).toBe(0);
    expect(again.calls.some((c) => c.method === "PATCH")).toBe(true);
  });

  it("posts a finding on the next run when the comment cap held it back", async () => {
    const gh = fakeGitHub();
    const r1 = await run(gh, reviewer([finding()]), { INPUT_COMMENT_CAP: "0" });
    expect(r1.posted).toBe(0);
    expect(r1.summary).toMatch(/Not posted inline:/);
    const r2 = await run(staleCopy(gh), reviewer([finding()]));
    expect(r2.posted).toBe(1);
  });

  it("ignores markers planted in other people's comments", async () => {
    const first = fakeGitHub();
    await run(first, reviewer([finding()]));
    const fp = first.review[0]!.body.match(/mpr:fp=([0-9a-f]{16})/)![1]!;
    const planted = fakeGitHub({
      issue: [{ id: 3, body: `lgtm <!-- mpr:summary --><!-- mpr:last=${headSha} --> <!-- mpr:fp=${fp} -->`, user: { login: "someone" } }],
      review: [{ body: `nice <!-- mpr:fp=${fp} -->`, user: { login: "someone" } }],
    });
    const r = await run(planted, reviewer([finding()]));
    expect(r.outcome).toBe("reviewed");
    expect(r.posted).toBe(1);
    expect(planted.calls.some((c) => c.method === "PATCH")).toBe(false);
  });

  it("lists an earlier finding that is no longer detected, and not one that still is", async () => {
    const gh = fakeGitHub();
    await run(gh, reviewer([finding()]));
    const gone = await run(staleCopy(gh), reviewer([]));
    expect(gone.summary).toMatch(/no longer detected[^\n]*\n- SW-RETAIN-CYCLE in `App\/Model.swift`/);
    const still = await run(staleCopy(gh), reviewer([finding()]));
    expect(still.summary).not.toMatch(/no longer detected/);
  });

  it("keeps the earlier summary and a neutral check when nothing changed since the last review", async () => {
    const gh = fakeGitHub({
      issue: [{ id: 5, body: `<!-- mpr:summary -->\n<!-- mpr:last=${headSha} -->`, user: { login: BOT } }],
      review: [{ body: "**SW-RETAIN-CYCLE** x <!-- mpr:fp=0123456789abcdef -->", user: { login: BOT }, path: "App/Model.swift" } as Comment],
    });
    let calls = 0;
    const counting: Runner = async (a, s2, o) => {
      calls++;
      return reviewer([finding()])(a, s2, o);
    };
    const r = await run(gh, counting);
    expect(calls).toBe(0);
    expect(r.summary).toMatch(/no source changes since the last review/);
    expect(gh.calls.some((c) => c.method === "PATCH")).toBe(false);
    expect(check(gh)).toMatchObject({ conclusion: "neutral" });
  });

  it("falls back to a file-level comment when GitHub refuses the line", async () => {
    const gh = fakeGitHub({ rejectRight: true });
    const r = await run(gh, reviewer([finding()]));
    expect(r.posted).toBe(1);
    const accepted = gh.calls.filter((c) => c.method === "POST" && c.path.endsWith("/pulls/7/comments")).at(-1)!;
    expect(accepted.body).toMatchObject({ subject_type: "file" });
  });

  it("writes only the summary in a dry run", async () => {
    const gh = fakeGitHub();
    const r = await run(gh, reviewer([finding()]), { INPUT_DRY_RUN: "true" });
    expect(r.posted).toBe(0);
    expect(gh.calls.some((c) => c.method === "POST" && c.path.endsWith("/pulls/7/comments"))).toBe(false);
    expect(r.summary).toMatch(/Not posted inline:\n- SW-RETAIN-CYCLE at `App\/Model.swift:4`/);
  });

  it("does not call earlier findings gone when the review never ran (default B1, spent budget)", async () => {
    const gh = fakeGitHub();
    await run(gh, reviewer([finding()]));
    const r = await run(staleCopy(gh), reviewer([finding()]), { INPUT_CONFIG: "B1", INPUT_MAX_RUN_TOKENS: "0" });
    expect(r.outcome).toBe("partial");
    expect(r.summary).not.toMatch(/no longer detected/);
  });

  it("stays neutral when a full re-review finds the posted finding again", async () => {
    const gh = fakeGitHub();
    await run(gh, reviewer([finding()]));
    const again = staleCopy(gh);
    await run(again, reviewer([finding()]));
    expect(check(again)).toMatchObject({ conclusion: "neutral" });
  });

  it("posts one comment for a group of findings of one rule, and none of them again on the next run", async () => {
    const two = [finding(), finding({ line_start: 3, line_end: 4, evidence: "func bind() {\n        handler = {" })];
    const gh = fakeGitHub();
    const r1 = await run(gh, reviewer(two), { INPUT_GROUP_THRESHOLD: "2" });
    expect(r1.posted).toBe(1);
    expect(gh.review).toHaveLength(1);
    expect(readFingerprints([gh.review[0]!.body]).size).toBe(2);
    expect(gh.review[0]!.body).toContain("found 1 more");
    expect(r1.summary).toContain("covering 2 findings");
    const r2 = await run(staleCopy(gh), reviewer(two), { INPUT_GROUP_THRESHOLD: "2" });
    expect(r2.posted).toBe(0);
    // Without grouping, the same two findings get a comment each.
    const plain = fakeGitHub();
    expect((await run(plain, reviewer(two), { INPUT_GROUP_THRESHOLD: "0" })).posted).toBe(2);
  });

  it("posts one comment for two findings of one rule in one construct", async () => {
    const gh = fakeGitHub();
    const r = await run(gh, reviewer([finding(), finding({ line_start: 5, line_end: 5, evidence: "self.refresh()" })]));
    expect(r.posted).toBe(1);
  });

  it("ends neutral, with a message, on invalid numeric or severity inputs", async () => {
    for (const over of [{ INPUT_MAX_RUN_TOKENS: "1e3x" }, { INPUT_COMMENT_CAP: "ten" }, { INPUT_MAX_FILES: "-1" }, { INPUT_MIN_SEVERITY: "High" }, { INPUT_CONFIG: "B1X" }]) {
      const gh = fakeGitHub();
      const r = await run(gh, reviewer([finding()]), over);
      expect(r.outcome).toBe("failed");
      expect(r.summary).toMatch(/Invalid input/);
      expect(check(gh)).toMatchObject({ conclusion: "neutral" });
    }
  });

  it("drops findings below the minimum severity", async () => {
    const gh = fakeGitHub();
    const r = await run(gh, reviewer([finding({ severity: "medium" })]), { INPUT_MIN_SEVERITY: "high" });
    expect(r.posted).toBe(0);
  });

  it("marks a spent token budget as partial: neutral, nothing posted, last-reviewed not moved", async () => {
    const gh = fakeGitHub();
    const r = await run(gh, reviewer([finding()]), { INPUT_MAX_RUN_TOKENS: "0" });
    expect(r.outcome).toBe("partial");
    expect(r.posted).toBe(0);
    expect(r.summary).toMatch(/Partial/);
    expect(r.summary).not.toContain(`mpr:last=${headSha}`);
    expect(check(gh)).toMatchObject({ conclusion: "neutral" });
  });

  it("treats a credential mismatch as a failure, not a spend limit", async () => {
    const gh = fakeGitHub();
    const wrong: Runner = async () => ({
      exitCode: 0,
      stdout:
        JSON.stringify({ type: "system", subtype: "init", apiKeySource: "ANTHROPIC_API_KEY" }) +
        "\n" +
        JSON.stringify({ type: "result", subtype: "success", is_error: false, structured_output: { findings: [] } }),
      stderr: "",
      timedOut: false,
    });
    const r = await run(gh, wrong);
    expect(r.outcome).toBe("failed");
    expect(r.summary).toMatch(/auth-mismatch/);
    expect(check(gh)).toMatchObject({ conclusion: "neutral" });
  });

  it("does not post a finding whose verification failed, and says so", async () => {
    const gh = fakeGitHub();
    const verifierDown: Runner = async (a, stdin, o) =>
      stdin.includes("Finding to check:") ? { exitCode: null, stdout: "", stderr: "", timedOut: true } : reviewer([finding()])(a, stdin, o);
    const r = await run(gh, verifierDown);
    expect(r.outcome).toBe("partial");
    expect(r.posted).toBe(0);
    expect(r.summary).toMatch(/could not be verified/);
    expect(check(gh)).toMatchObject({ conclusion: "neutral" });
  });

  it("turns a failed review into a neutral check that blocks nothing", async () => {
    const gh = fakeGitHub();
    const broken: Runner = async () => ({ exitCode: 1, stdout: "garbage", stderr: "", timedOut: false });
    const r = await run(gh, broken);
    expect(r.outcome).toBe("failed");
    expect(r.posted).toBe(0);
    expect(check(gh)).toMatchObject({ conclusion: "neutral" });
  });

  it("logs the CLI's reason for a failed review, and keeps it out of the check", async () => {
    const gh = fakeGitHub();
    const expired: Runner = async () => ({
      exitCode: 1,
      stdout: init + JSON.stringify({ type: "result", subtype: "success", is_error: true, result: "OAuth token has expired" }),
      stderr: "",
      timedOut: false,
    });
    const lines: string[] = [];
    const r = await runAction({ env: await env(), cwd: repo, fetch: gh.fetchImpl, runner: expired, log: (m) => lines.push(m) });
    expect(r.outcome).toBe("failed");
    expect(lines.join("\n")).toContain("OAuth token has expired");
    expect(JSON.stringify(check(gh))).not.toContain("OAuth token has expired");
  });
});

describe("action: state across pushes, and edge cases", () => {
  it("turns green when nothing is found and nothing of ours stands", async () => {
    const gh = fakeGitHub();
    const r = await run(gh, reviewer([]));
    expect(r.outcome).toBe("reviewed");
    expect(check(gh)).toMatchObject({ conclusion: "success" });
  });

  it("keeps listing a finding once it is gone, and stays green, on later pushes", async () => {
    const gh = fakeGitHub();
    await run(gh, reviewer([finding()]));
    const second = staleCopy(gh);
    const r2 = await run(second, reviewer([]));
    expect(r2.summary).toMatch(/no longer detected/);
    expect(check(second)).toMatchObject({ conclusion: "success" });
    // A later full review that again finds nothing still lists it and stays green.
    const third = staleCopy(second);
    const r3 = await run(third, reviewer([]));
    expect(r3.summary).toMatch(/no longer detected[^\n]*\n- SW-RETAIN-CYCLE/);
    expect(check(third)).toMatchObject({ conclusion: "success" });
    // A push with no source changes stays green, because the earlier finding is known to be gone.
    const summaryBody = third.issue.find((c) => c.user.login === BOT)!.body;
    const fourth = fakeGitHub({ review: third.review, issue: [{ id: 99, body: summaryBody.replace(/mpr:last=[0-9a-f]+/, `mpr:last=${headSha}`), user: { login: BOT } }] });
    await run(fourth, reviewer([]));
    expect(check(fourth)).toMatchObject({ conclusion: "success" });
  });

  it("says plainly, in the summary and the check, when bot_login is wrong", async () => {
    const gh = fakeGitHub({ login: "my-app[bot]" });
    const r = await run(gh, reviewer([finding()]));
    const body = gh.issue.find((c) => c.user.login === "my-app[bot]")!.body;
    expect(body).toMatch(/Set the Action's `bot_login` input to `my-app\[bot\]`/);
    expect(check(gh)).toMatchObject({ conclusion: "neutral", output: { title: "bot_login is wrong: set it to my-app[bot]" } });
    expect(r.posted).toBe(1);
  });

  it("keeps the review's result when only the check write fails, and does not write it twice", async () => {
    const gh = fakeGitHub({ checkStatus: 502 });
    const r = await run(gh, reviewer([finding()]));
    expect(r.outcome).toBe("reviewed");
    expect(r.posted).toBe(1);
    expect(gh.calls.filter((c) => c.path.endsWith("/check-runs"))).toHaveLength(1);
  });

  it("refuses misread inputs instead of guessing", async () => {
    const cases: [Record<string, string>, RegExp][] = [
      [{ INPUT_DRY_RUN: "yes" }, /dry_run "yes" must be true or false/],
      [{ INPUT_TIMEOUT_MS: "0" }, /timeout_ms must be at least 1/],
      [{ INPUT_RULES: "SW-RETAIN-CYCLE,SW-RETAIN-CYCL" }, /SW-RETAIN-CYCL \(not a rule\)/],
      // Every rule outside version 1 (deferred, or in development without a test set) is refused.
      ...RULE_IDS.filter((id) => !VERSION_1_RULES.includes(id)).map(
        (id) => [{ INPUT_RULES: `SW-RETAIN-CYCLE,${id}` }, new RegExp(`${id} \\(not in version 1`)] as [Record<string, string>, RegExp],
      ),
      [{ INPUT_AUTH_MODE: "key" }, /invalid input auth_mode/],
      [{ INPUT_MAX_FILES: "0" }, /max_files must be at least 1/],
    ];
    for (const [over, message] of cases) {
      const gh = fakeGitHub();
      const r = await run(gh, reviewer([finding()]), over);
      expect(r.summary).toMatch(message);
      expect(r.posted).toBe(0);
    }
  });

  it("reads markers only from the summary's header, not from a file name further down", () => {
    const planted = "<!-- mpr:summary -->\n### mobile-pr-reviewer\n- `<!-- mpr:last=abcdef1 -->.swift`";
    expect(readLastReviewed(planted)).toBeNull();
    expect(readLastReviewed("<!-- mpr:summary -->\n<!-- mpr:last=abcdef1 -->\n### x")).toBe("abcdef1");
  });
});

describe("posting helpers", () => {
  it("neutralises links, mentions and suggestion blocks, and redacts secrets", () => {
    expect(sanitise("see https://x.y/z and @bob, [a](http://q)")).toBe("see [link removed] and @\u200bbob, a");
    expect(sanitise("```suggestion\nx\n```")).toBe("```text\nx\n```");
    expect(redactSecrets("key sk-ant-abcdefghijklmnop and ghp_" + "a".repeat(36)).redacted).toBe(2);
    expect(commentBody(finding({ explanation: "token sk-ant-abcdefghijklmnopq" }) as never, "0".repeat(16))).toContain("[redacted]");
  });

  it("groups three or more findings of one rule under the most severe, and leaves smaller groups alone", () => {
    const it_ = (rule: string, severity: string, n: number) => ({ f: { rule_id: rule, severity } as never, fp: String(n) });
    const items = [it_("ERR-SWALLOWED", "medium", 1), it_("SW-MAIN-THREAD", "high", 2), it_("ERR-SWALLOWED", "high", 3), it_("ERR-SWALLOWED", "low", 4), it_("SW-MAIN-THREAD", "low", 5)];
    const { units, members } = groupBySameRule(items, 3);
    expect(units.map((u) => u.fp)).toEqual(["2", "3", "5"]);
    expect(members.get(items[2]!)!.map((m) => m.fp)).toEqual(["1", "4"]);
    expect(groupBySameRule(items, 0).units).toHaveLength(5);
    expect(groupBySameRule(items, 4).units).toHaveLength(5);
  });

  it("lists the grouped findings in the lead comment and carries all their fingerprints", () => {
    const body = commentBody(finding() as never, "a".repeat(16), undefined, [
      { file: "App/B.swift", line: 9, fp: "b".repeat(16) },
      { file: "App/<C>.swift", line: 3, fp: "c".repeat(16) },
    ]);
    expect(body).toContain("found 2 more");
    expect(body).toContain("`App/B.swift:9`");
    expect(body).toContain("`App/_C_.swift:3`");
    expect([...readFingerprints([body])].sort()).toEqual(["a", "b", "c"].map((x) => x.repeat(16)));
  });

  it("closes a fence the model left open, so the footer still renders", () => {
    const body = commentBody(finding({ suggested_fix: "Do this:\n```swift\nhandler = nil" }) as never, "0".repeat(16));
    const fences = body.split("<sub>")[0]!.match(/^\s*```/gm) ?? [];
    expect(fences.length % 2).toBe(0);
  });

  it("renders its own footer while escaping the model's HTML", () => {
    const body = commentBody(finding({ explanation: "a <img src=x> here" }) as never, "0".repeat(16));
    expect(body).toContain("<sub>mobile-pr-reviewer");
    expect(body).not.toContain("&lt;sub>");
    expect(body).toContain("&lt;img");
  });

  it("leaves code as written: generics and attributes inside fences and code spans are not escaped", () => {
    expect(sanitise("Use:\n```swift\nlet t: Task<Void, Never>\n@MainActor func f() {}\n```\nthen <img src=x>")).toBe(
      "Use:\n```swift\nlet t: Task<Void, Never>\n@MainActor func f() {}\n```\nthen &lt;img src=x>",
    );
    expect(sanitise("a `Array<Int>` b <b>")).toBe("a `Array<Int>` b &lt;b>");
    // An escaped backtick does not open a span, so the HTML after it is escaped.
    expect(sanitise("\\`<img>`")).toContain("&lt;img");
    // A fence opened by four backticks is not closed by three.
    expect(sanitise("````\n<a>\n```\n<b>\n````\n<c>")).toBe("````\n<a>\n```\n<b>\n````\n&lt;c>");
  });

  it("closes an open fence with the marker that opened it", () => {
    const tilde = commentBody(finding({ suggested_fix: "Do this:\n~~~swift\nhandler = nil" }) as never, "0".repeat(16));
    expect(tilde.split("\n\n<sub>")[0]).toMatch(/\n~~~$/);
    const four = commentBody(finding({ suggested_fix: "Do this:\n````swift\nhandler = nil" }) as never, "0".repeat(16));
    expect(four.split("\n\n<sub>")[0]).toMatch(/\n````$/);
  });

  it("rewrites suggestion fences nested in quotes and lists", () => {
    expect(sanitise("> ```suggestion\n> x")).not.toMatch(/suggestion/);
    expect(sanitise("- ```suggestion\n  x")).not.toMatch(/suggestion/);
    expect(sanitise("1. ~~~ suggestion\n   x")).not.toMatch(/suggestion/);
  });

  it("strips every route to a one-click change, a link or rendered HTML", () => {
    expect(sanitise("~~~suggestion\nx\n~~~")).toBe("~~~text\nx\n~~~");
    expect(sanitise("  ````   suggestion\nx")).toBe("  ````text\nx");
    expect(sanitise("go to www.evil-example.com/login now")).toBe("go to [link removed] now");
    expect(sanitise('<a href="//evil-example.com/x">x</a>')).not.toMatch(/<a|evil-example/);
  });

  it("gives one fingerprint per rule and construct, whichever line or quote the model chose", async () => {
    const parsed = await ParsedFile.parse(HEAD, "swift");
    const file = { path: "App/Model.swift", head: HEAD, change: fileChange(BASE, HEAD), parsed };
    const a = fingerprint(finding() as never, file);
    expect(fingerprint(finding({ evidence: "self.refresh()", line_start: 5, line_end: 5 }) as never, file)).toBe(a);
    expect(fingerprint(finding({ line_start: 8, line_end: 8 }) as never, file)).not.toBe(a);
    expect(fingerprint(finding({ rule_id: "IAP-TXN-LIFECYCLE" }) as never, file)).not.toBe(a);
    expect(readFingerprints([`x <!-- mpr:fp=${a} --> y`]).has(a)).toBe(true);
  });

  it("knows which new-side lines GitHub shows", async () => {
    const parsed = await ParsedFile.parse(HEAD, "swift");
    expect([...rightSideLines(fileChange(BASE, HEAD), parsed.lineCount)].sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("offers the nearest changed line in the construct, then a removed line, when the anchor is outside the diff", async () => {
    const before = "final class M {\n    func a() {\n        one()\n        two()\n        three()\n        four()\n        five()\n        six()\n        seven()\n        eight()\n        cleanup()\n    }\n}\n";
    const after = before.replace("        eight()\n", "        eight2()\n").replace("        cleanup()\n", "");
    const parsed = await ParsedFile.parse(after, "swift");
    const file = { path: "M.swift", head: after, change: fileChange(before, after), parsed };
    const p = placementCandidates(finding({ file: "M.swift", line_start: 3, line_end: 3 }) as never, file);
    expect(p[0]).toMatchObject({ kind: "line", side: "RIGHT", line: 10, note: "about line 3" });
    expect(p[1]).toMatchObject({ kind: "line", side: "LEFT", line: 10 });
    expect(p.at(-1)).toMatchObject({ kind: "file" });
  });

  it("honours an in-code suppression on the line or the line above", async () => {
    const head = HEAD.replace("        handler = {", "        // mpr-ignore SW-RETAIN-CYCLE\n        handler = {");
    const parsed = await ParsedFile.parse(head, "swift");
    const file = { path: "App/Model.swift", head, change: fileChange(BASE, head), parsed };
    expect(suppressed(finding({ line_start: 5 }) as never, file)).toBe(true);
    expect(suppressed(finding({ line_start: 5, rule_id: "IAP-TXN-LIFECYCLE" }) as never, file)).toBe(false);
  });
});

describe("action: incremental review across real commits", () => {
  it("re-reviews a file whose finding was held back, even when the next push touches only another file", async () => {
    // A second repository: a PR with two in-scope files, then a push touching only one.
    const r2 = await mkdtemp(join(tmpdir(), "mpr-action-inc-"));
    const g = (args: string[]) => execFileSync("git", args, { cwd: r2, encoding: "utf8" }).trim();
    try {
      g(["init", "-q", "-b", "main"]);
      g(["config", "user.email", "t@example.com"]);
      g(["config", "user.name", "t"]);
      await mkdir(join(r2, "App"));
      await writeFile(join(r2, "App/Model.swift"), BASE);
      await writeFile(join(r2, "App/Other.swift"), "final class Other {\n}\n");
      g(["add", "."]);
      g(["commit", "-qm", "base"]);
      const base = g(["rev-parse", "HEAD"]);
      await writeFile(join(r2, "App/Model.swift"), HEAD);
      await writeFile(join(r2, "App/Other.swift"), "final class Other {\n    func x() {}\n}\n");
      g(["commit", "-qam", "first push"]);
      const first = g(["rev-parse", "HEAD"]);
      await writeFile(join(r2, "App/Other.swift"), "final class Other {\n    func x() {}\n    func y() {}\n}\n");
      g(["commit", "-qam", "second push"]);
      const second = g(["rev-parse", "HEAD"]);
      const envFor = async (headSha2: string, over: Record<string, string> = {}) => {
        const eventPath = join(r2, "..", `event-inc-${Math.random().toString(36).slice(2)}.json`);
        await writeFile(eventPath, JSON.stringify({ pull_request: { number: 7, base: { sha: base, repo: { full_name: "o/r" } }, head: { sha: headSha2, repo: { full_name: "o/r" } } } }));
        return { GITHUB_EVENT_PATH: eventPath, INPUT_AUTH_MODE: "subscription", CLAUDE_CODE_OAUTH_TOKEN: "o", INPUT_GITHUB_TOKEN: "t", INPUT_CONFIG: "C3", INPUT_RULES: "SW-RETAIN-CYCLE", PATH: process.env.PATH, ...over };
      };
      // Two findings in different constructs; a cap of 1 holds the second back.
      const two = [finding(), finding({ line_start: 3, line_end: 4, evidence: "func bind() {\n        handler = {" })];
      const onlyModel: Runner = async (a, stdin, o) => (stdin.includes('path="App/Model.swift"') ? reviewer(two)(a, stdin, o) : ok({ findings: [] }));
      const gh = fakeGitHub();
      const r1 = await runAction({ env: await envFor(first, { INPUT_COMMENT_CAP: "1" }), cwd: r2, fetch: gh.fetchImpl, runner: onlyModel, log: () => {} });
      expect(r1.posted).toBe(1);
      expect(check(gh)).toMatchObject({ conclusion: "neutral" });
      const next = fakeGitHub({ review: gh.review, issue: gh.issue });
      const r2run = await runAction({ env: await envFor(second), cwd: r2, fetch: next.fetchImpl, runner: onlyModel, log: () => {} });
      expect(r2run.posted).toBe(1);
    } finally {
      await rm(r2, { recursive: true, force: true });
    }
  });
});

describe("GitHub client", () => {
  it("waits as Retry-After says on a rate limit, and does not repeat a POST that failed with 5xx", async () => {
    const { GitHub } = await import("../src/github.js");
    let calls = 0;
    const limited: Fetch = async () => {
      calls++;
      const headers = { get: (k: string) => (k === "retry-after" && calls === 1 ? "0.01" : null) };
      return calls === 1
        ? { status: 403, headers, json: async () => ({}), text: async () => "{}" }
        : { status: 200, headers, json: async () => [], text: async () => "[]" };
    };
    expect(await new GitHub("t", "o/r", limited).issueComments(7)).toEqual([]);
    expect(calls).toBe(2);
    let posts = 0;
    const flaky: Fetch = async () => {
      posts++;
      return { status: 502, json: async () => ({}), text: async () => "{}" };
    };
    await expect(new GitHub("t", "o/r", flaky).checkRun("abc", "neutral", "t", "s")).rejects.toThrow(/502/);
    expect(posts).toBe(1);
  });
});

describe("GitHub client: rate limits", () => {
  it("backs off briefly on a 5xx even though a reset time is sent, and waits for the reset when the limit is spent", async () => {
    const { GitHub } = await import("../src/github.js");
    const far = String(Math.floor(Date.now() / 1000) + 3600);
    let n = 0;
    const flaky: Fetch = async () => {
      n++;
      const headers = { get: (k: string) => (k === "x-ratelimit-reset" ? far : k === "x-ratelimit-remaining" ? "4000" : null) };
      return n === 1 ? { status: 502, headers, json: async () => ({}), text: async () => "{}" } : { status: 200, headers, json: async () => [], text: async () => "[]" };
    };
    const t0 = Date.now();
    await new GitHub("t", "o/r", flaky).issueComments(7);
    expect(Date.now() - t0).toBeLessThan(3000);

    const soon = String(Math.floor(Date.now() / 1000) + 1);
    let m = 0;
    const spent: Fetch = async () => {
      m++;
      const headers = { get: (k: string) => (k === "x-ratelimit-reset" ? soon : k === "x-ratelimit-remaining" ? "0" : null) };
      return m === 1 ? { status: 429, headers, json: async () => ({}), text: async () => "{}" } : { status: 200, headers, json: async () => [], text: async () => "[]" };
    };
    expect(await new GitHub("t", "o/r", spent, undefined, 5000).issueComments(7)).toEqual([]);
    expect(m).toBe(2);
  });
});

describe("action: a grouped comment across two files", () => {
  it("is not called gone while a finding it stands for may remain in a file this push did not change", async () => {
    // Run 1 groups a high finding in Model.swift with a low one in Other.swift (one comment, on Model.swift).
    // The next push fixes only Model.swift. Other.swift's finding must keep the comment standing.
    const r2 = await mkdtemp(join(tmpdir(), "mpr-action-group-"));
    const g = (args: string[]) => execFileSync("git", args, { cwd: r2, encoding: "utf8" }).trim();
    const other = (s: string) => s.replace("class Model", "class Other");
    try {
      g(["init", "-q", "-b", "main"]);
      g(["config", "user.email", "t@example.com"]);
      g(["config", "user.name", "t"]);
      await mkdir(join(r2, "App"));
      await writeFile(join(r2, "App/Model.swift"), BASE);
      await writeFile(join(r2, "App/Other.swift"), other(BASE));
      g(["add", "."]);
      g(["commit", "-qm", "base"]);
      const base = g(["rev-parse", "HEAD"]);
      await writeFile(join(r2, "App/Model.swift"), HEAD);
      await writeFile(join(r2, "App/Other.swift"), other(HEAD));
      g(["commit", "-qam", "first push"]);
      const first = g(["rev-parse", "HEAD"]);
      await writeFile(join(r2, "App/Model.swift"), HEAD.replace("handler = {\n            self.refresh()", "handler = { [weak self] in\n            self?.refresh()"));
      g(["commit", "-qam", "fix Model only"]);
      const second = g(["rev-parse", "HEAD"]);
      const envFor = async (sha: string, over: Record<string, string> = {}) => {
        const eventPath = join(r2, "..", `event-grp-${Math.random().toString(36).slice(2)}.json`);
        await writeFile(eventPath, JSON.stringify({ pull_request: { number: 7, base: { sha: base, repo: { full_name: "o/r" } }, head: { sha, repo: { full_name: "o/r" } } } }));
        return { GITHUB_EVENT_PATH: eventPath, INPUT_AUTH_MODE: "subscription", CLAUDE_CODE_OAUTH_TOKEN: "o", INPUT_GITHUB_TOKEN: "t", INPUT_CONFIG: "C3", INPUT_RULES: "SW-RETAIN-CYCLE", INPUT_GROUP_THRESHOLD: "2", PATH: process.env.PATH, ...over };
      };
      let modelFixed = false;
      const runner: Runner = async (a, stdin, o) => {
        if (stdin.includes('path="App/Model.swift"')) return modelFixed ? ok({ findings: [] }) : reviewer([finding()])(a, stdin, o);
        if (stdin.includes('path="App/Other.swift"')) return reviewer([finding({ file: "App/Other.swift", severity: "low" })])(a, stdin, o);
        return reviewer([])(a, stdin, o);
      };
      const gh = fakeGitHub();
      const r1 = await runAction({ env: await envFor(first), cwd: r2, fetch: gh.fetchImpl, runner, log: () => {} });
      expect(r1.posted).toBe(1);
      expect(gh.review).toHaveLength(1);
      expect(gh.review[0]!.path).toBe("App/Model.swift");
      expect(readFingerprints([gh.review[0]!.body]).size).toBe(2);

      modelFixed = true;
      // Other.swift is reviewed with Model.swift, finds its bug again, and the comment stands.
      const next = fakeGitHub({ review: gh.review, issue: gh.issue });
      const r2run = await runAction({ env: await envFor(second), cwd: r2, fetch: next.fetchImpl, runner, log: () => {} });
      expect(r2run.summary).not.toMatch(/no longer detected/);
      expect(check(next)).toMatchObject({ conclusion: "neutral" });

      // Other.swift cannot be reviewed this time (file cap of 1): still not gone, still neutral.
      // (Run 2 updated the summary in place, so its last-reviewed commit is set back to the first push.)
      const capped = fakeGitHub({ review: gh.review, issue: gh.issue.map((c) => ({ ...c, body: c.body.replace(/mpr:last=[0-9a-f]+/, `mpr:last=${first}`) })) });
      const r3 = await runAction({ env: await envFor(second, { INPUT_MAX_FILES: "1" }), cwd: r2, fetch: capped.fetchImpl, runner, log: () => {} });
      expect(r3.summary).not.toMatch(/no longer detected/);
      expect(check(capped)).toMatchObject({ conclusion: "neutral" });
      // The file over the cap is carried as pending, encoded in the summary header.
      expect(r3.summary).toMatch(/App\/Other.swift \(over the 1-file cap/);
      expect(readPending(capped.issue.find((c) => c.user.login === BOT)!.body)).toEqual(["App/Other.swift"]);
    } finally {
      await rm(r2, { recursive: true, force: true });
    }
  });
});

describe("action: file names and failures", () => {
  it("reviews a file whose name has non-ASCII characters", async () => {
    const r2 = await mkdtemp(join(tmpdir(), "mpr-action-name-"));
    const g = (args: string[]) => execFileSync("git", args, { cwd: r2, encoding: "utf8" }).trim();
    try {
      g(["init", "-q", "-b", "main"]);
      g(["config", "user.email", "t@example.com"]);
      g(["config", "user.name", "t"]);
      await mkdir(join(r2, "App"));
      await writeFile(join(r2, "App/Café.swift"), BASE);
      g(["add", "."]);
      g(["commit", "-qm", "base"]);
      const base = g(["rev-parse", "HEAD"]);
      await writeFile(join(r2, "App/Café.swift"), HEAD);
      g(["commit", "-qam", "head"]);
      const head = g(["rev-parse", "HEAD"]);
      const eventPath = join(r2, "..", `event-name-${Math.random().toString(36).slice(2)}.json`);
      await writeFile(eventPath, JSON.stringify({ pull_request: { number: 7, base: { sha: base, repo: { full_name: "o/r" } }, head: { sha: head, repo: { full_name: "o/r" } } } }));
      const gh = fakeGitHub();
      const r = await runAction({
        env: { GITHUB_EVENT_PATH: eventPath, INPUT_AUTH_MODE: "subscription", CLAUDE_CODE_OAUTH_TOKEN: "o", INPUT_GITHUB_TOKEN: "t", INPUT_CONFIG: "C3", INPUT_RULES: "SW-RETAIN-CYCLE", PATH: process.env.PATH },
        cwd: r2,
        fetch: gh.fetchImpl,
        runner: reviewer([finding({ file: "App/Café.swift" })]),
        log: () => {},
      });
      expect(r.summary).toMatch(/1 file\(s\) reviewed/);
      expect(r.posted).toBe(1);
      expect(gh.review[0]!.path).toBe("App/Café.swift");
    } finally {
      await rm(r2, { recursive: true, force: true });
    }
  });

  it("ends with a summary, not an exception, when the event file cannot be read", async () => {
    const gh = fakeGitHub();
    const r = await run(gh, reviewer([finding()]), { GITHUB_EVENT_PATH: join(repo, "..", "no-such-event.json") });
    expect(r.outcome).toBe("skipped");
    expect(r.summary).toMatch(/could not read the event file/);
  });

  it("keeps the review when a comment cannot be posted: the finding goes to the summary", async () => {
    const gh = fakeGitHub();
    const broken: Fetch = async (url, init) => {
      if (init.method === "POST" && url.endsWith("/pulls/7/comments")) throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } });
      return gh.fetchImpl(url, init);
    };
    const r = await runAction({ env: await env(), cwd: repo, fetch: broken, runner: reviewer([finding()]), log: () => {} });
    expect(r.outcome).toBe("reviewed");
    expect(r.posted).toBe(0);
    expect(r.summary).toMatch(/Not posted inline:\n- SW-RETAIN-CYCLE at `App\/Model.swift:4`/);
  });
});

describe("GitHub client: network errors", () => {
  it("retries a read after a dropped connection, and a POST only when it was never sent", async () => {
    const { GitHub } = await import("../src/github.js");
    const net = (code: string) => Object.assign(new TypeError("fetch failed"), { cause: { code } });
    let gets = 0;
    const dropOnce: Fetch = async () => {
      if (++gets === 1) throw net("ECONNRESET");
      return { status: 200, json: async () => [], text: async () => "[]" };
    };
    expect(await new GitHub("t", "o/r", dropOnce, undefined, 5).issueComments(7)).toEqual([]);
    expect(gets).toBe(2);

    let posts = 0;
    const resetPost: Fetch = async () => {
      posts++;
      throw net("ECONNRESET");
    };
    await expect(new GitHub("t", "o/r", resetPost, undefined, 5).checkRun("abc", "neutral", "t", "s")).rejects.toThrow(/fetch failed/);
    expect(posts).toBe(1);

    let refused = 0;
    const refusedOnce: Fetch = async () => {
      if (++refused === 1) throw net("ECONNREFUSED");
      return { status: 201, json: async () => ({}), text: async () => "{}" };
    };
    await new GitHub("t", "o/r", refusedOnce, undefined, 5).checkRun("abc", "neutral", "t", "s");
    expect(refused).toBe(2);
  });
});
