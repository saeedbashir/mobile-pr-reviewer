/**
 * Contract test against the real CLI (plan sections 5 and 7). Run on every CLI
 * version change. It checks enforcement, not acceptance:
 *
 *  1. The result JSON still has the fields the wrapper reads.
 *  2. --max-budget-usd actually stops a run.
 *  3. The process timeout actually stops a run.
 *
 * The raw outputs are saved to eval/recorded/contract/ so CI can replay them
 * without a key. Exit code 1 if any check fails.
 *
 * Usage: MPR_AUTH_MODE=subscription npm run probe:contract
 */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callClaude, cliVersion, parseAuthMode, parseResult, type CallOptions } from "../src/claude.js";

const mode = parseAuthMode(process.env.MPR_AUTH_MODE);
const model = process.env.MPR_MODEL || "claude-sonnet-5-5";
const effort = process.env.MPR_EFFORT || "medium";

const REQUIRED_FIELDS = [
  "type",
  "subtype",
  "is_error",
  "duration_ms",
  "num_turns",
  "total_cost_usd",
  "usage",
  "modelUsage",
  "session_id",
  "structured_output",
];

const work = await mkdtemp(join(tmpdir(), "mpr-contract-"));
const sys = join(work, "system.md");
await writeFile(sys, "Answer the user's request. Return the schema's fields only.\n");
const base: Omit<CallOptions, "prompt" | "jsonSchema" | "maxBudgetUsd" | "timeoutMs"> = {
  mode,
  systemPromptFile: sys,
  model,
  effort,
};
const okSchema = JSON.stringify({
  type: "object",
  properties: { ok: { type: "boolean" } },
  required: ["ok"],
  additionalProperties: false,
});
const essaySchema = JSON.stringify({
  type: "object",
  properties: { text: { type: "string" } },
  required: ["text"],
  additionalProperties: false,
});

const checks: { name: string; pass: boolean; detail: string }[] = [];
const recorded = join(process.cwd(), "eval", "recorded", "contract");
await mkdir(recorded, { recursive: true });

// 1. Shape.
const ok = await callClaude({ ...base, prompt: "Set ok to true.", jsonSchema: okSchema, maxBudgetUsd: 0.5, timeoutMs: 120_000 });
const okResult = parseResult(ok.rawStdout) ?? {};
const missing = REQUIRED_FIELDS.filter((f) => !(f in okResult));
checks.push({
  name: "result has the fields the wrapper reads",
  pass: ok.ok && missing.length === 0,
  detail: ok.ok ? (missing.length ? `missing: ${missing.join(", ")}` : `turns ${ok.numTurns}, cost ${ok.costUsd}`) : `${ok.failure}: ${ok.reason}`,
});
// No side model: only the requested model may appear in the usage.
const extraModels = Object.keys(ok.usage).filter((m) => m !== model);
checks.push({
  name: "no model other than the requested one is called",
  pass: ok.ok && extraModels.length === 0,
  detail: extraModels.length ? `also called: ${extraModels.join(", ")}` : `models: ${Object.keys(ok.usage).join(", ")}`,
});
// Informational, never a failure: whether the CLI knows this model's price.
const basis = ok.usage[model]?.costBasis ?? "unreported";
await writeFile(join(recorded, "success.json"), ok.rawStdout);

// 2. Budget cap. Structured output needs two turns, so a cap far below one turn's cost must stop it.
const capped = await callClaude({ ...base, prompt: "Set ok to true.", jsonSchema: okSchema, maxBudgetUsd: 0.000001, timeoutMs: 120_000 });
checks.push({
  name: "--max-budget-usd stops the run",
  pass: !capped.ok && capped.failure === "budget-exceeded",
  detail: capped.ok ? "run succeeded despite the cap" : `${capped.failure}; reported cost ${capped.costUsd}`,
});
await writeFile(join(recorded, "budget-exceeded.json"), capped.rawStdout);

// 3. Process timeout.
const slow = await callClaude({
  ...base,
  prompt: "Write a 3,000-word essay on the history of mobile operating systems in the text field.",
  jsonSchema: essaySchema,
  maxBudgetUsd: 0.5,
  timeoutMs: 3_000,
});
checks.push({
  name: "process timeout stops the run",
  pass: !slow.ok && slow.failure === "timeout",
  detail: slow.ok ? "finished inside 3 s" : `${slow.failure}: ${slow.reason}`,
});

await rm(work, { recursive: true, force: true });
const report = {
  checked_at: new Date().toISOString(),
  cli_version: await cliVersion(),
  mode,
  model,
  effort,
  cost_basis: basis,
  cost_note:
    basis === "list"
      ? "total_cost_usd uses list prices"
      : "the CLI does not know this model's price; total_cost_usd is not reliable and cost must be recomputed from token counts",
  checks,
};
const dir = join(process.cwd(), "results", "contract");
await mkdir(dir, { recursive: true });
await writeFile(join(dir, `contract-${report.cli_version}.json`), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
process.exit(checks.every((c) => c.pass) ? 0 : 1);
