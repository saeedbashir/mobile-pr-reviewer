import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  allowedEnvKeys,
  buildArgs,
  callClaude,
  childEnv,
  interpret,
  NON_RETRYABLE,
  parseAuthMode,
  processRunner,
  type CallOptions,
} from "../src/claude.js";
import { costFromUsage } from "../src/cost.js";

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
    NPM_TOKEN: "npm",
  };

  it("passes nothing outside the allowlist", () => {
    for (const mode of ["api-key", "subscription"] as const) {
      const keys = Object.keys(childEnv(mode, parent));
      expect(keys.every((k) => allowedEnvKeys(mode).includes(k))).toBe(true);
      expect(keys).not.toContain("GITHUB_TOKEN");
      expect(keys).not.toContain("ANTHROPIC_AUTH_TOKEN");
    }
  });

  it("passes the API key only in api-key mode, and the OAuth token only in subscription mode", () => {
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

  it("asks for stream-json, so the credential source is visible", () => {
    const args = buildArgs(opts());
    expect(value(args, "--output-format")).toBe("stream-json");
    expect(args).toContain("--verbose");
  });

  it("keeps no transcript of the reviewed code", () => {
    for (const mode of ["api-key", "subscription"] as const) expect(buildArgs(opts({ mode }))).toContain("--no-session-persistence");
  });

  it("does not use --max-turns, and pins model and effort", () => {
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
  it("reads a real successful run, with the credential source from its init event", () => {
    const r = interpret(recorded("success.json"), meta);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.output).toEqual({ ok: true });
    expect(Object.keys(r.usage)).toEqual(["claude-sonnet-5-5"]);
    expect(r.usage["claude-sonnet-5-5"]?.outputTokens).toBeGreaterThan(0);
    expect(r.apiKeySource).toBe("none");
  });

  it("reads a real budget stop as a failure that is not retried, keeping its tokens", () => {
    const r = interpret(recorded("budget-exceeded.json"), meta);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.failure).toBe("budget-exceeded");
      expect(NON_RETRYABLE.has(r.failure)).toBe(true);
    }
    expect(costFromUsage(r.usage).usd).toBeGreaterThan(0);
  });

  it("refuses a run whose credential source does not match the mode", () => {
    const init = JSON.stringify({ type: "system", subtype: "init", apiKeySource: "ANTHROPIC_API_KEY" });
    const res = JSON.stringify({ type: "result", subtype: "success", is_error: false, structured_output: { a: 1 } });
    const r = interpret(`${init}\n${res}\n`, meta);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.failure).toBe("auth-mismatch");
    expect(interpret(`${init}\n${res}\n`, { ...meta, mode: "api-key" as never }).ok).toBe(true);
  });

  it("classifies the other failures", () => {
    const initLine = `{"type":"system","subtype":"init","apiKeySource":"none"}\n`;
    const res = (extra: object) => JSON.stringify({ type: "result", subtype: "success", is_error: false, ...extra });
    const kind = (raw: string, m = meta) => {
      // Garbage and empty output are tested as they are; everything else gets an init event.
      const out = raw.startsWith("{\"type\":\"result\"") && !raw.includes("structured_output\":{\"a\":1}}") ? initLine + raw : raw;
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
    const init = `{"type":"system","subtype":"init","apiKeySource":"none"}`;
    expect(kind(`[${init},${res({ structured_output: { a: 1 } })}]`)).toBe("ok");
    expect(kind(`${init}\n${res({ structured_output: { a: 1 } })}\n`)).toBe("ok");
    expect(kind(res({ structured_output: { a: 1 } }))).toBe("no-init");
  });
});

describe("cost from tokens", () => {
  it("prices known models and names the rest", () => {
    const c = costFromUsage({
      "claude-sonnet-5-5": { inputTokens: 1_000_000, outputTokens: 100_000, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, cacheCreation1hInputTokens: 0, costUSD: 0, costBasis: "unknown" },
      other: { inputTokens: 5, outputTokens: 5, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, cacheCreation1hInputTokens: 0, costUSD: 0, costBasis: "unknown" },
    });
    expect(c.usd).toBeCloseTo(3);
    expect(c.unpriced).toEqual(["other"]);
  });

  it("prices one-hour cache writes higher than five-minute ones, using the result's split", () => {
    const init = JSON.stringify({ type: "system", subtype: "init", apiKeySource: "none" });
    const res = JSON.stringify({
      type: "result",
      subtype: "success",
      is_error: false,
      structured_output: {},
      usage: { cache_creation: { ephemeral_1h_input_tokens: 750_000, ephemeral_5m_input_tokens: 250_000 } },
      modelUsage: { "claude-sonnet-5-5": { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 1_000_000 } },
    });
    const r = interpret(`${init}\n${res}\n`, meta);
    expect(r.usage["claude-sonnet-5-5"]?.cacheCreation1hInputTokens).toBe(750_000);
    // 0.75M at $4 plus 0.25M at $2.50.
    expect(costFromUsage(r.usage).usd).toBeCloseTo(3.625);
  });
});

describe("running a CLI process (fake executable, no key)", () => {
  const run = (prompt: string, over: Partial<CallOptions> = {}) =>
    callClaude(opts({ prompt, ...over }), processRunner(FAKE), { ...process.env, GITHUB_TOKEN: "ghs_secret", ANTHROPIC_API_KEY: "sk" });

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
    expect(out.env.every((k) => allowedEnvKeys("subscription").includes(k) || k === "__CF_USER_TEXT_ENCODING")).toBe(true);
    expect(out.argv).not.toContain("ENV");
  });

  it("fails a call with no init event, since the credential is then unknown", async () => {
    const r = await run("NOINIT");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.failure).toBe("no-init");
  });

  it("fails a call that used the wrong credential", async () => {
    const r = await run("WRONGKEY");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.failure).toBe("auth-mismatch");
  });

  it("keeps a multi-byte character split across output chunks", async () => {
    const r = await run("UTF8");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.output).toEqual({ text: "café é" });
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
