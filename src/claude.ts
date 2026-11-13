import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Plan section 5. The mode is always explicit, never inferred from which
 * variables happen to be set: the CLI prefers ANTHROPIC_API_KEY when present,
 * so guessing would bill a key on a laptop that has one exported.
 */
export type AuthMode = "api-key" | "subscription";

export function parseAuthMode(value: string | undefined): AuthMode {
  if (value === "api-key" || value === "subscription") return value;
  throw new Error(`MPR_AUTH_MODE must be "api-key" or "subscription", got ${JSON.stringify(value ?? null)}`);
}

/**
 * Flags that isolate a subscription-mode call, since bare mode cannot be used
 * there (it never reads a subscription login). Chosen from the isolation probe;
 * see docs/adr/0002-auth-modes-and-isolation.md and results/isolation/.
 */
export const SUBSCRIPTION_ISOLATION_FLAGS = ["--setting-sources", "", "--safe-mode"];

/** Variables every call may see. Everything else in the parent environment is dropped. */
const BASE_ENV = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "TMPDIR",
  "LANG",
  "LC_ALL",
  "SYSTEMROOT",
  // Corporate networks: proxies and custom roots.
  "HTTPS_PROXY",
  "HTTP_PROXY",
  "NO_PROXY",
  "https_proxy",
  "http_proxy",
  "no_proxy",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
];

const MODE_ENV: Record<AuthMode, string[]> = {
  "api-key": ["ANTHROPIC_API_KEY"],
  subscription: ["CLAUDE_CODE_OAUTH_TOKEN"],
};

/** Every variable the child may receive in a mode, including the two the wrapper sets itself. */
export function allowedEnvKeys(mode: AuthMode): string[] {
  return [...BASE_ENV, ...MODE_ENV[mode], "DISABLE_AUTOUPDATER", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC"];
}

/**
 * Builds the child environment from an allowlist. GITHUB_TOKEN never reaches the
 * CLI, and in subscription mode neither does any API key or auth token.
 */
export function childEnv(mode: AuthMode, parent: NodeJS.ProcessEnv): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of [...BASE_ENV, ...MODE_ENV[mode]]) {
    const value = parent[key];
    if (value !== undefined && value !== "") env[key] = value;
  }
  if (mode === "api-key" && !env.ANTHROPIC_API_KEY) {
    throw new Error("api-key mode needs ANTHROPIC_API_KEY");
  }
  // Keep the pinned CLI version: no self-update mid-run.
  env.DISABLE_AUTOUPDATER = "1";
  // Without this, every call also sends about 900 tokens to a small side model,
  // and telemetry leaves the machine. Measured on CLI 2.1.259; see docs/adr/0002.
  env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = "1";
  return env;
}

export interface CallOptions {
  mode: AuthMode;
  /** Replaces the default system prompt. */
  systemPromptFile: string;
  /** JSON Schema (draft-07) for structured output. */
  jsonSchema: string;
  /** Sent on stdin, never as an argument. */
  prompt: string;
  model: string;
  effort: string;
  /** The CLI's own cap. A real limit, unlike --max-turns, which is not enforced (plan section 5). */
  maxBudgetUsd: number;
  /** Process timeout. The other real limit. */
  timeoutMs: number;
}

export function buildArgs(o: CallOptions): string[] {
  const args = [
    "-p",
    // stream-json, not json: only the init event says which credential the CLI
    // actually used, and plan section 5 requires that to be recorded.
    "--output-format",
    "stream-json",
    "--verbose",
    "--model",
    o.model,
    "--effort",
    o.effort,
    "--system-prompt-file",
    o.systemPromptFile,
    "--json-schema",
    o.jsonSchema,
    "--tools",
    "",
    "--strict-mcp-config",
    // Without this every call leaves a transcript of the reviewed code under
    // ~/.claude/projects. Found on 13 November 2026 after the development runs.
    "--no-session-persistence",
    "--max-budget-usd",
    String(o.maxBudgetUsd),
  ];
  if (o.mode === "api-key") args.push("--bare");
  else args.push(...SUBSCRIPTION_ISOLATION_FLAGS);
  return args;
}

export interface ModelUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadInputTokens: number;
  cacheCreationInputTokens: number;
  /**
   * The part of cacheCreationInputTokens written with the one-hour cache, which
   * is priced higher than the five-minute one. Taken from the result's usage
   * split; 0 when the split is not reported.
   */
  cacheCreation1hInputTokens: number;
  costUSD: number;
  costBasis: string;
}

function readUsage(raw: unknown, split?: unknown): Record<string, ModelUsage> {
  const s = (split ?? {}) as { ephemeral_1h_input_tokens?: number; ephemeral_5m_input_tokens?: number };
  const h1 = s.ephemeral_1h_input_tokens ?? 0;
  const m5 = s.ephemeral_5m_input_tokens ?? 0;
  const share1h = h1 + m5 > 0 ? h1 / (h1 + m5) : 0;
  const out: Record<string, ModelUsage> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [model, u] of Object.entries(raw as Record<string, Record<string, unknown>>)) {
    const n = (k: string) => (typeof u?.[k] === "number" ? (u[k] as number) : 0);
    out[model] = {
      inputTokens: n("inputTokens"),
      outputTokens: n("outputTokens"),
      cacheReadInputTokens: n("cacheReadInputTokens"),
      cacheCreationInputTokens: n("cacheCreationInputTokens"),
      cacheCreation1hInputTokens: Math.round(n("cacheCreationInputTokens") * share1h),
      costUSD: n("costUSD"),
      costBasis: typeof u?.costBasis === "string" ? u.costBasis : "unreported",
    };
  }
  return out;
}

/**
 * The credential source the CLI must report in its init event for each mode.
 * Anything else (for example an API key found by keychain in subscription mode)
 * fails the call before its result is used.
 */
export const EXPECTED_KEY_SOURCE: Record<AuthMode, string> = {
  "api-key": "ANTHROPIC_API_KEY",
  subscription: "none",
};

export type FailureKind =
  | "spawn-error"
  | "auth-mismatch"
  | "no-init"
  | "timeout"
  | "no-result"
  | "budget-exceeded"
  | "structured-output-retries-exhausted"
  | "cli-error"
  | "no-structured-output";

interface Common {
  mode: AuthMode;
  costUsd: number;
  durationMs: number;
  numTurns: number | null;
  /**
   * Tokens per model as the CLI reports them. Kept because total_cost_usd is a
   * client-side estimate, and for a model the CLI does not recognise its cost
   * basis is "unknown": cost must then be recomputed from tokens and prices.
   */
  usage: Record<string, ModelUsage>;
  /** The credential source the CLI reported, from its init event; null if none was seen. */
  apiKeySource: string | null;
  /** Raw stdout, kept so scoring changes never need a model call (plan section 7, harness). */
  rawStdout: string;
  stderrTail: string;
}

export type CallResult =
  | ({ ok: true; output: unknown; sessionId: string | null } & Common)
  | ({ ok: false; failure: FailureKind; reason: string } & Common);

/**
 * Events from CLI output: newline-delimited JSON from stream-json, or a single
 * object or array from the json format (older recordings).
 */
export function parseEvents(stdout: string): Record<string, unknown>[] {
  const text = stdout.trim();
  if (!text) return [];
  const asObjects = (v: unknown): Record<string, unknown>[] =>
    (Array.isArray(v) ? v : [v]).filter((i): i is Record<string, unknown> => !!i && typeof i === "object");
  try {
    return asObjects(JSON.parse(text));
  } catch {
    return text.split("\n").flatMap((line) => {
      try {
        return asObjects(JSON.parse(line));
      } catch {
        return [];
      }
    });
  }
}

export function parseResult(stdout: string): Record<string, unknown> | null {
  return parseEvents(stdout).findLast((e) => e.type === "result") ?? null;
}

export function apiKeySourceOf(stdout: string): string | null {
  const init = parseEvents(stdout).find((e) => e.type === "system" && e.subtype === "init");
  return typeof init?.apiKeySource === "string" ? init.apiKeySource : null;
}

/** Failures that would repeat on retry: the harness records them and moves on. */
export const NON_RETRYABLE: ReadonlySet<FailureKind> = new Set<FailureKind>(["budget-exceeded", "auth-mismatch"]);

/** Turns CLI stdout into a CallResult. Pure, so recorded outputs can be replayed in tests. */
export function interpret(
  stdout: string,
  meta: { mode: AuthMode; exitCode: number | null; timedOut: boolean; spawnError?: string; stderr: string; wallMs: number },
): CallResult {
  const base: Common = {
    mode: meta.mode,
    costUsd: 0,
    durationMs: meta.wallMs,
    numTurns: null,
    usage: {},
    apiKeySource: apiKeySourceOf(stdout),
    rawStdout: stdout,
    stderrTail: meta.stderr.slice(-500),
  };
  if (meta.spawnError) return { ...base, ok: false, failure: "spawn-error", reason: meta.spawnError };
  if (meta.timedOut) return { ...base, ok: false, failure: "timeout", reason: `killed after ${meta.wallMs} ms` };

  const r = parseResult(stdout);
  if (!r) {
    return { ...base, ok: false, failure: "no-result", reason: `no result object (exit ${meta.exitCode})` };
  }
  const expected = EXPECTED_KEY_SOURCE[meta.mode];
  if (base.apiKeySource === null) {
    // stream-json with --verbose always starts with an init event; without it
    // the credential used is unknown, so the result is not used.
    return { ...base, ok: false, failure: "no-init", reason: "no init event, so the credential used is unknown" };
  }
  if (base.apiKeySource !== expected) {
    return {
      ...base,
      ok: false,
      failure: "auth-mismatch",
      reason: `the CLI used credential source "${base.apiKeySource}" in ${meta.mode} mode; expected "${expected}"`,
    };
  }
  const common: Common = {
    ...base,
    costUsd: typeof r.total_cost_usd === "number" ? r.total_cost_usd : 0,
    durationMs: typeof r.duration_ms === "number" ? r.duration_ms : meta.wallMs,
    numTurns: typeof r.num_turns === "number" ? r.num_turns : null,
    usage: readUsage(r.modelUsage, (r.usage as { cache_creation?: unknown } | undefined)?.cache_creation),
  };
  const subtype = String(r.subtype ?? "");
  if (subtype === "error_max_budget_usd") {
    return { ...common, ok: false, failure: "budget-exceeded", reason: "the CLI stopped at --max-budget-usd" };
  }
  if (subtype === "error_max_structured_output_retries") {
    return { ...common, ok: false, failure: "structured-output-retries-exhausted", reason: subtype };
  }
  if (r.is_error === true || subtype !== "success") {
    return { ...common, ok: false, failure: "cli-error", reason: `${subtype || "error"}: ${String(r.result ?? "").slice(0, 300)}` };
  }
  // Absent when a run ends without valid structured output, so it is always checked.
  if (r.structured_output === undefined || r.structured_output === null) {
    return { ...common, ok: false, failure: "no-structured-output", reason: "success without structured_output" };
  }
  return {
    ...common,
    ok: true,
    output: r.structured_output,
    sessionId: typeof r.session_id === "string" ? r.session_id : null,
  };
}

export interface Runner {
  (args: string[], stdin: string, opts: { cwd: string; env: Record<string, string>; timeoutMs: number }): Promise<{
    exitCode: number | null;
    stdout: string;
    stderr: string;
    timedOut: boolean;
    spawnError?: string;
  }>;
}

export function processRunner(bin: string): Runner {
  return (args, stdin, { cwd, env, timeoutMs }) =>
    new Promise((resolve) => {
      let stdout = "";
      let stderr = "";
      let timedOut = false;
      let settled = false;
      const child = spawn(bin, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"] });
      const kill = setTimeout(() => {
        timedOut = true;
        child.kill("SIGTERM");
        setTimeout(() => child.kill("SIGKILL"), 5_000).unref();
      }, timeoutMs);
      const done = (r: { exitCode: number | null; spawnError?: string }) => {
        if (settled) return;
        settled = true;
        clearTimeout(kill);
        resolve({ ...r, stdout, stderr, timedOut });
      };
      // Decode as a stream so a multi-byte character split across chunks survives.
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (d: string) => (stdout += d));
      child.stderr.on("data", (d: string) => (stderr += d));
      child.on("error", (e) => done({ exitCode: null, spawnError: String(e) }));
      child.on("close", (code) => done({ exitCode: code }));
      child.stdin.on("error", () => {});
      child.stdin.end(stdin);
    });
}

/**
 * One headless call. Never throws for a failed run: callers turn a failure into
 * a neutral check, so an outage cannot block a merge.
 */
export async function callClaude(
  o: CallOptions,
  runner: Runner = processRunner(process.env.MPR_CLAUDE_BIN || "claude"),
  parentEnv: NodeJS.ProcessEnv = process.env,
): Promise<CallResult> {
  const env = childEnv(o.mode, parentEnv);
  // Always an empty folder, never a checkout: nothing from the reviewed code can load.
  const cwd = await mkdtemp(join(tmpdir(), "mpr-call-"));
  const started = Date.now();
  try {
    const r = await runner(buildArgs(o), o.prompt, { cwd, env, timeoutMs: o.timeoutMs });
    return interpret(r.stdout, {
      mode: o.mode,
      exitCode: r.exitCode,
      timedOut: r.timedOut,
      spawnError: r.spawnError,
      stderr: r.stderr,
      wallMs: Date.now() - started,
    });
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

export async function cliVersion(bin = process.env.MPR_CLAUDE_BIN || "claude"): Promise<string> {
  const r = await processRunner(bin)(["--version"], "", {
    cwd: tmpdir(),
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "" },
    timeoutMs: 15_000,
  });
  return r.stdout.trim().split(/\s+/)[0] ?? "unknown";
}
