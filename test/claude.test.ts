import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildArgs,
  callClaude,
  childEnv,
  interpret,
  parseAuthMode,
  processRunner,
  type CallOptions,
} from "../src/claude.js";

const recorded = (name: string) => readFileSync(join(__dirname, "..", "eval", "recorded", "contract", name), "utf8");
const meta: { mode: "subscription"; exitCode: number | null; timedOut: boolean; stderr: string; wallMs: number } = {
  mode: "subscription",
  exitCode: 0,
  timedOut: false,
  stderr: "",
  wallMs: 5,
};
const FAKE = join(__dirname, "fixtures", "fake-claude.mjs");

const opts = (over: Partial<CallOptions> = {}): CallOptions => ({
  mode: "subscription",
  systemPromptFile: "/tmp/system.md",
  jsonSchema: "{}",
  prompt: "OK",
  model: "claude-sonnet-5-5",
  effort: "medium",
  maxBudgetUsd: 0.5,
  timeoutMs: 20_000,
  ...over,
});

describe("auth mode", () => {
  it("must be explicit", () => {
    expect(parseAuthMode("api-key")).toBe("api-key");
    expect(parseAuthMode("subscription")).toBe("subscription");
    expect(() => parseAuthMode(undefined)).toThrow(/must be/);
    expect(() => parseAuthMode("auto")).toThrow(/must be/);
  });
});

describe("child environment", () => {
  const parent = {
    PATH: "/bin",
    HOME: "/home/x",
    GITHUB_TOKEN: "ghs_secret",
    ANTHROPIC_API_KEY: "sk-key",
    ANTHROPIC_AUTH_TOKEN: "auth",
    CLAUDE_CODE_OAUTH_TOKEN: "oauth",
    AWS_SECRET_ACCESS_KEY: "aws",
  };

  it("never passes GITHUB_TOKEN or unrelated secrets", () => {
    for (const mode of ["api-key", "subscription"] as const) {
      const env = childEnv(mode, parent);
      expect(env.GITHUB_TOKEN).toBeUndefined();
      expect(env.AWS_SECRET_ACCESS_KEY).toBeUndefined();
      expect(env.ANTHROPIC_AUTH_TOKEN).toBeUndefined();
      expect(env.PATH).toBe("/bin");
    }
  });

  it("passes the API key only in api-key mode", () => {
    expect(childEnv("api-key", parent).ANTHROPIC_API_KEY).toBe("sk-key");
    expect(childEnv("api-key", parent).CLAUDE_CODE_OAUTH_TOKEN).toBeUndefined();
    expect(childEnv("subscription", parent).ANTHROPIC_API_KEY).toBeUndefined();
    expect(childEnv("subscription", parent).CLAUDE_CODE_OAUTH_TOKEN).toBe("oauth");
  });

  it("refuses api-key mode without a key", () => {
    expect(() => childEnv("api-key", { PATH: "/bin" })).toThrow(/ANTHROPIC_API_KEY/);
  });

  it("turns off self-update and non-essential traffic", () => {
    const env = childEnv("subscription", parent);
    expect(env.DISABLE_AUTOUPDATER).toBe("1");
    expect(env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC).toBe("1");
  });
});

describe("flags", () => {
  const value = (args: string[], flag: string) => args[args.indexOf(flag) + 1];

  it("uses bare mode only with an API key, and safe mode for a subscription", () => {
    expect(buildArgs(opts({ mode: "api-key" }))).toContain("--bare");
    expect(buildArgs(opts({ mode: "api-key" }))).not.toContain("--safe-mode");
    const sub = buildArgs(opts());
    expect(sub).not.toContain("--bare");
    expect(sub).toContain("--safe-mode");
    expect(value(sub, "--setting-sources")).toBe("");
  });

  it("gives the model no tools and no MCP servers in either mode", () => {
    for (const mode of ["api-key", "subscription"] as const) {
      const args = buildArgs(opts({ mode }));
      expect(value(args, "--tools")).toBe("");
      expect(args).toContain("--strict-mcp-config");
    }
  });

  it("relies on the budget cap, not on --max-turns, and pins model and effort", () => {
    const args = buildArgs(opts({ maxBudgetUsd: 0.25 }));
    expect(args).not.toContain("--max-turns");
    expect(value(args, "--max-budget-usd")).toBe("0.25");
    expect(value(args, "--model")).toBe("claude-sonnet-5-5");
    expect(value(args, "--effort")).toBe("medium");
  });

  it("never puts the prompt on the command line", () => {
    expect(buildArgs(opts({ prompt: "SECRET-PROMPT" })).join(" ")).not.toContain("SECRET-PROMPT");
  });
});

describe("interpreting recorded CLI output", () => {
  it("reads a real successful run", () => {
    const r = interpret(recorded("success.json"), meta);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.output).toEqual({ ok: true });
    expect(Object.keys(r.usage)).toEqual(["claude-sonnet-5-5"]);
    expect(r.usage["claude-sonnet-5-5"]?.outputTokens).toBeGreaterThan(0);
  });

  it("reads a real budget stop as a failure, keeping its cost", () => {
    const r = interpret(recorded("budget-exceeded.json"), meta);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.failure).toBe("budget-exceeded");
    expect(r.costUsd).toBeGreaterThan(0);
  });

  it("classifies the other failures", () => {
    const res = (extra: object) => JSON.stringify({ type: "result", subtype: "success", is_error: false, ...extra });
    const kind = (out: string, m = meta) => {
      const r = interpret(out, m);
      return r.ok ? "ok" : r.failure;
    };
    expect(kind(res({ subtype: "error_max_structured_output_retries", is_error: true }))).toBe(
      "structured-output-retries-exhausted",
    );
    expect(kind(res({ is_error: true, result: "Not logged in" }))).toBe("cli-error");
    expect(kind(res({ subtype: "error_during_execution" }))).toBe("cli-error");
    expect(kind(res({}))).toBe("no-structured-output");
    expect(kind(res({ structured_output: null }))).toBe("no-structured-output");
    expect(kind("garbage")).toBe("no-result");
    expect(kind("")).toBe("no-result");
    expect(kind("", { ...meta, timedOut: true })).toBe("timeout");
    expect(kind("", { ...meta, exitCode: null })).toBe("no-result");
    expect(kind(`[{"type":"system"},${res({ structured_output: { a: 1 } })}]`)).toBe("ok");
  });
});

describe("running a CLI process (fake executable, no key)", () => {
  const run = (prompt: string, over: Partial<CallOptions> = {}, env: NodeJS.ProcessEnv = process.env) =>
    callClaude(opts({ prompt, ...over }), processRunner(FAKE), { ...env, GITHUB_TOKEN: "ghs_secret", ANTHROPIC_API_KEY: "sk" });

  it("returns structured output on success", async () => {
    const r = await run("OK");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.output).toEqual({ findings: [] });
  });

  it("starts the CLI in an empty folder with only allowlisted variables", async () => {
    const r = await run("ENV");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const out = r.output as { env: string[]; cwdEntries: string[]; argv: string[] };
    expect(out.cwdEntries).toEqual([]);
    expect(out.env).not.toContain("GITHUB_TOKEN");
    expect(out.env).not.toContain("ANTHROPIC_API_KEY");
    expect(out.argv).not.toContain("ENV");
  });

  it("turns a hang into a timeout failure", async () => {
    const r = await run("HANG", { timeoutMs: 500 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.failure).toBe("timeout");
  });

  it("turns a crash or unreadable output into a failure, never an exception", async () => {
    for (const p of ["CRASH", "GARBAGE"]) {
      const r = await run(p);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.failure).toBe("no-result");
    }
  });

  it("turns a missing executable into a failure", async () => {
    const r = await callClaude(opts(), processRunner("/nonexistent/claude"), process.env);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.failure).toBe("spawn-error");
  });
});
