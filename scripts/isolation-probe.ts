/**
 * Milestone 1, step 2: what does each isolation setting actually load?
 *
 * Runs one tiny structured-output call per variant with stream-json output and
 * records, from the CLI's own init event and result: the tools, MCP servers,
 * skills, slash commands, agents and plugins the session had, the memory paths,
 * and the input tokens the call used. A system prompt that is truly replaced
 * shows up as a small, equal token count across isolated variants.
 *
 * Usage: npm run probe:isolation [-- --model haiku]
 * Cost: one small call per variant. API-key variants run only if ANTHROPIC_API_KEY is set.
 */
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { childEnv, cliVersion, processRunner, type AuthMode } from "../src/claude.js";

const model = process.argv.includes("--model") ? process.argv[process.argv.indexOf("--model") + 1]! : "haiku";
const bin = process.env.MPR_CLAUDE_BIN || "claude";

interface Variant {
  id: string;
  mode: AuthMode;
  flags: string[];
  emptyConfigDir?: boolean;
  note: string;
}

const ISOLATED = ["--tools", "", "--strict-mcp-config", "--setting-sources", ""];
const variants: Variant[] = [
  { id: "S0-none", mode: "subscription", flags: [], note: "No isolation flags; the default a naive script gets." },
  { id: "S1-flags", mode: "subscription", flags: ISOLATED, note: "No tools, strict MCP, no settings sources." },
  { id: "S2-flags+safe", mode: "subscription", flags: [...ISOLATED, "--safe-mode"], note: "S1 plus --safe-mode." },
  {
    id: "S3-flags+emptyconfig",
    mode: "subscription",
    flags: ISOLATED,
    emptyConfigDir: true,
    note: "S1 with CLAUDE_CONFIG_DIR pointing at an empty folder.",
  },
  { id: "A1-bare", mode: "api-key", flags: [...ISOLATED.slice(0, 3), "--bare"], note: "API key with --bare: the reference." },
];

function summarise(stdout: string) {
  const events = stdout
    .split("\n")
    .filter(Boolean)
    .flatMap((l) => {
      try {
        return [JSON.parse(l) as Record<string, unknown>];
      } catch {
        return [];
      }
    });
  const init = events.find((e) => e.type === "system" && e.subtype === "init") ?? {};
  const result = events.findLast((e) => e.type === "result") ?? {};
  const usage = (result.usage ?? {}) as Record<string, number>;
  const len = (k: string) => (Array.isArray(init[k]) ? (init[k] as unknown[]).length : null);
  // Counts, not names or paths: the committed file must not describe the developer's machine.
  return {
    tools_count: Array.isArray(init.tools) ? init.tools.length : null,
    tools_other_than_structured_output: Array.isArray(init.tools) ? (init.tools as string[]).filter((t) => t !== "StructuredOutput").length : null,
    mcp_servers: len("mcp_servers"),
    skills: len("skills"),
    slash_commands: len("slash_commands"),
    agents: len("agents"),
    plugins: len("plugins"),
    auto_memory_on: !!init.memory_paths,
    output_style: init.output_style ?? null,
    apiKeySource: init.apiKeySource ?? null,
    result_subtype: result.subtype ?? null,
    is_error: result.is_error ?? null,
    structured_output_present: result.structured_output !== undefined && result.structured_output !== null,
    input_tokens_total:
      (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0),
    num_turns: result.num_turns ?? null,
    cost_usd: result.total_cost_usd ?? null,
    result_text: typeof result.result === "string" ? result.result.slice(0, 200) : null,
  };
}

const work = await mkdtemp(join(tmpdir(), "mpr-probe-"));
const sys = join(work, "system.md");
await writeFile(sys, "Return ok set to true. Nothing else.\n");
const schema = JSON.stringify({
  type: "object",
  properties: { ok: { type: "boolean" } },
  required: ["ok"],
  additionalProperties: false,
});

const rows: Record<string, unknown>[] = [];
for (const v of variants) {
  if (v.mode === "api-key" && !process.env.ANTHROPIC_API_KEY) {
    rows.push({ id: v.id, note: v.note, skipped: "ANTHROPIC_API_KEY not set" });
    continue;
  }
  const env = childEnv(v.mode, process.env);
  if (v.emptyConfigDir) {
    const dir = join(work, `config-${v.id}`);
    await mkdir(dir);
    env.CLAUDE_CONFIG_DIR = dir;
  }
  const cwd = await mkdtemp(join(work, "cwd-"));
  const args = [
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    "--model",
    model,
    "--system-prompt-file",
    sys,
    "--json-schema",
    schema,
    "--max-budget-usd",
    "0.2",
    ...v.flags,
  ];
  const r = await processRunner(bin)(args, "Go.", { cwd, env, timeoutMs: 120_000 });
  rows.push({ id: v.id, note: v.note, flags: v.flags, exit: r.exitCode, timedOut: r.timedOut, ...summarise(r.stdout) });
  console.error(`${v.id}: done`);
}
await rm(work, { recursive: true, force: true });

const out = {
  probed_at: new Date().toISOString(),
  cli_version: await cliVersion(bin),
  model,
  variants: rows,
};
const dir = join(process.cwd(), "results", "isolation");
await mkdir(dir, { recursive: true });
const file = join(dir, `probe-${out.cli_version}.json`);
await writeFile(file, JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
console.error(`written ${file}`);
