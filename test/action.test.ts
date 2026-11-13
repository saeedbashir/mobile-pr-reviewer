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

/** An in-memory GitHub that records every call. `rejectRight` makes line comments on the new side fail with 422. */
function fakeGitHub(opts: { reviewBodies?: string[]; issue?: { id: number; body: string }[]; rejectRight?: boolean } = {}) {
  const calls: { method: string; path: string; body?: Record<string, unknown> }[] = [];
  const reviewBodies = [...(opts.reviewBodies ?? [])];
  const issue = [...(opts.issue ?? [])];
  const fetchImpl: Fetch = async (url, init) => {
    const path = url.replace("https://api.github.com", "").replace(/[?&]per_page=100&page=\d+/, "");
    const body = init.body ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
    calls.push({ method: init.method, path, body });
    const res = (status: number, data: unknown) => ({ status, json: async () => data, text: async () => JSON.stringify(data) });
    if (init.method === "GET" && path.endsWith("/pulls/7/comments")) return res(200, reviewBodies.map((b) => ({ body: b })));
    if (init.method === "GET" && path.endsWith("/issues/7/comments")) return res(200, issue);
    if (init.method === "POST" && path.endsWith("/pulls/7/comments")) {
      if (opts.rejectRight && body?.side === "RIGHT") return res(422, { message: "line not in diff" });
      reviewBodies.push(String(body?.body));
      return res(201, {});
    }
    if (init.method === "POST" && path.endsWith("/issues/7/comments")) {
      issue.push({ id: 99, body: String(body?.body) });
      return res(201, {});
    }
    if (init.method === "PATCH") return res(200, {});
    if (init.method === "POST" && path.endsWith("/check-runs")) return res(201, {});
    return res(404, {});
  };
  return { fetchImpl, calls, reviewBodies, issue };
}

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
    const r = await runAction({ env: await env({ CLAUDE_CODE_OAUTH_TOKEN: undefined }), cwd: repo, fetch: gh.fetchImpl, log: () => {} });
    expect(r.outcome).toBe("skipped");
    expect(r.summary).toMatch(/CLAUDE_CODE_OAUTH_TOKEN/);
    expect(gh.calls).toHaveLength(0);
  });
});

describe("action: a review", () => {
  it("posts one sanitised comment with a fingerprint, writes the summary with the reviewed commit, and a neutral check", async () => {
    const gh = fakeGitHub();
    const r = await runAction({ env: await env(), cwd: repo, fetch: gh.fetchImpl, runner: reviewer([finding()]), log: () => {} });
    expect(r.outcome).toBe("reviewed");
    expect(r.posted).toBe(1);
    const comment = gh.calls.find((c) => c.method === "POST" && c.path.endsWith("/pulls/7/comments"))!;
    expect(comment.body).toMatchObject({ path: "App/Model.swift", line: 4, side: "RIGHT", commit_id: headSha });
    const text = String(comment.body!.body);
    expect(text).toMatch(/<!-- mpr:fp=[0-9a-f]{16} -->/);
    expect(text).not.toMatch(/https:\/\//);
    expect(text).not.toMatch(/```suggestion/);
    expect(text).not.toMatch(/(^|\s)@someone/);
    const summary = gh.calls.find((c) => c.method === "POST" && c.path.endsWith("/issues/7/comments"))!;
    expect(String(summary.body!.body)).toContain(`<!-- mpr:last=${headSha} -->`);
    const check = gh.calls.find((c) => c.path.endsWith("/check-runs"))!;
    expect(check.body).toMatchObject({ conclusion: "neutral", head_sha: headSha });
  });

  it("does not post the same finding twice on a second run", async () => {
    const gh = fakeGitHub();
    await runAction({ env: await env(), cwd: repo, fetch: gh.fetchImpl, runner: reviewer([finding()]), log: () => {} });
    const again = fakeGitHub({ reviewBodies: gh.reviewBodies, issue: gh.issue.map((c) => ({ ...c, body: c.body.replace(/mpr:last=[0-9a-f]+/, "mpr:last=0000000") })) });
    const r = await runAction({ env: await env(), cwd: repo, fetch: again.fetchImpl, runner: reviewer([finding()]), log: () => {} });
    expect(r.posted).toBe(0);
    // The stale last-reviewed commit is gone, so it was a full review, then deduplicated.
    expect(r.summary).not.toMatch(/changed since the last review/);
    expect(again.calls.some((c) => c.method === "PATCH")).toBe(true);
  });

  it("reviews nothing new when the last reviewed commit is the head", async () => {
    const gh = fakeGitHub({ issue: [{ id: 5, body: `<!-- mpr:summary -->\n<!-- mpr:last=${"x".repeat(0)}${headSha} -->` }] });
    let calls = 0;
    const counting: Runner = async (a, s, o) => {
      calls++;
      return reviewer([finding()])(a, s, o);
    };
    const r = await runAction({ env: await env(), cwd: repo, fetch: gh.fetchImpl, runner: counting, log: () => {} });
    expect(calls).toBe(0);
    expect(r.summary).toMatch(/0 file\(s\) reviewed \(changed since the last review\)/);
    expect(gh.calls.find((c) => c.path.endsWith("/check-runs"))!.body).toMatchObject({ conclusion: "success" });
  });

  it("falls back to a file-level comment when GitHub refuses the line", async () => {
    const gh = fakeGitHub({ rejectRight: true });
    const r = await runAction({ env: await env(), cwd: repo, fetch: gh.fetchImpl, runner: reviewer([finding()]), log: () => {} });
    expect(r.posted).toBe(1);
    const accepted = gh.calls.filter((c) => c.method === "POST" && c.path.endsWith("/pulls/7/comments")).at(-1)!;
    expect(accepted.body).toMatchObject({ subject_type: "file" });
  });

  it("writes only the summary in a dry run", async () => {
    const gh = fakeGitHub();
    const r = await runAction({ env: await env({ INPUT_DRY_RUN: "true" }), cwd: repo, fetch: gh.fetchImpl, runner: reviewer([finding()]), log: () => {} });
    expect(r.posted).toBe(0);
    expect(gh.calls.some((c) => c.method === "POST" && c.path.endsWith("/pulls/7/comments"))).toBe(false);
    expect(r.summary).toMatch(/Not posted inline:\n- SW-RETAIN-CYCLE at `App\/Model.swift:4`/);
  });

  it("drops findings below the minimum severity", async () => {
    const gh = fakeGitHub();
    const r = await runAction({ env: await env({ INPUT_MIN_SEVERITY: "high" }), cwd: repo, fetch: gh.fetchImpl, runner: reviewer([finding({ severity: "medium" })]), log: () => {} });
    expect(r.posted).toBe(0);
  });

  it("turns a failed review into a neutral check that blocks nothing", async () => {
    const gh = fakeGitHub();
    const broken: Runner = async () => ({ exitCode: 1, stdout: "garbage", stderr: "", timedOut: false });
    const r = await runAction({ env: await env(), cwd: repo, fetch: gh.fetchImpl, runner: broken, log: () => {} });
    expect(r.outcome).toBe("failed");
    expect(r.posted).toBe(0);
    expect(gh.calls.find((c) => c.path.endsWith("/check-runs"))!.body).toMatchObject({ conclusion: "neutral" });
  });
});

describe("posting helpers", () => {
  it("neutralises links, mentions and suggestion blocks, and redacts secrets", () => {
    expect(sanitise("see https://x.y/z and @bob, [a](http://q)")).toBe("see [link removed] and @​bob, a");
    expect(sanitise("```suggestion\nx\n```")).toBe("```text\nx\n```");
    expect(redactSecrets("key sk-ant-abcdefghijklmnop and ghp_" + "a".repeat(36)).redacted).toBe(2);
    expect(commentBody(finding({ explanation: "token sk-ant-abcdefghijklmnopq" }) as never, "0".repeat(16))).toContain("[redacted]");
  });

  it("gives a stable fingerprint that ignores where the model's quote starts", async () => {
    const parsed = await ParsedFile.parse(HEAD, "swift");
    const file = { path: "App/Model.swift", head: HEAD, change: fileChange(BASE, HEAD), parsed };
    const a = fingerprint(finding() as never, file);
    expect(fingerprint(finding({ evidence: "self.refresh()", line_end: 5 }) as never, file)).toBe(a);
    expect(fingerprint(finding({ line_start: 5 }) as never, file)).not.toBe(a);
    expect(readFingerprints([`x <!-- mpr:fp=${a} --> y`]).has(a)).toBe(true);
  });

  it("knows which new-side lines GitHub shows, and orders the fallbacks", async () => {
    const parsed = await ParsedFile.parse(HEAD, "swift");
    const change = fileChange(BASE, HEAD);
    const lines = rightSideLines(change, parsed.lineCount);
    expect([...lines].sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const file = { path: "App/Model.swift", head: HEAD, change, parsed };
    const kinds = placementCandidates(finding() as never, file).map((p) => p.kind);
    expect(kinds[0]).toBe("line");
    expect(kinds.at(-1)).toBe("file");
  });

  it("honours an in-code suppression on the line or the line above", async () => {
    const head = HEAD.replace("        handler = {", "        // mpr-ignore SW-RETAIN-CYCLE\n        handler = {");
    const parsed = await ParsedFile.parse(head, "swift");
    const file = { path: "App/Model.swift", head, change: fileChange(BASE, head), parsed };
    expect(suppressed(finding({ line_start: 5 }) as never, file)).toBe(true);
    expect(suppressed(finding({ line_start: 5, rule_id: "IAP-TXN-LIFECYCLE" }) as never, file)).toBe(false);
  });
});
