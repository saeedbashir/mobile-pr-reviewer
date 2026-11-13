#!/usr/bin/env node
// Stands in for the Claude Code CLI in keyless tests. Behaviour is chosen by the
// prompt on stdin, because the wrapper deliberately passes no extra variables.
import { readdirSync } from "node:fs";

let input = "";
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", () => {
  const mode = input.trim().split(/\s+/)[0];
  // Every real stream-json run starts with an init event naming the credential.
  const init = () => process.stdout.write(JSON.stringify({ type: "system", subtype: "init", apiKeySource: "none" }) + "\n");
  const result = (extra) =>
    init() &&
    process.stdout.write(
      JSON.stringify({
        type: "result",
        subtype: "success",
        is_error: false,
        duration_ms: 12,
        num_turns: 2,
        total_cost_usd: 0.01,
        session_id: "fake",
        modelUsage: { "fake-model": { inputTokens: 10, outputTokens: 5, costUSD: 0.01, costBasis: "list" } },
        ...extra,
      }),
    );
  switch (mode) {
    case "OK":
      return result({ structured_output: { findings: [] } });
    case "ENV":
      return result({ structured_output: { env: Object.keys(process.env).sort(), cwdEntries: readdirSync(process.cwd()), argv: process.argv.slice(2) } });
    case "HANG":
      setTimeout(() => result({ structured_output: { late: true } }), 60_000);
      return;
    case "WRONGKEY":
      process.stdout.write(JSON.stringify({ type: "system", subtype: "init", apiKeySource: "ANTHROPIC_API_KEY" }) + "\n");
      process.stdout.write(JSON.stringify({ type: "result", subtype: "success", is_error: false, structured_output: { findings: [] } }));
      return;
    case "NOINIT":
      process.stdout.write(JSON.stringify({ type: "result", subtype: "success", is_error: false, structured_output: { findings: [] } }));
      return;
    case "UTF8": {
      // A multi-byte character split across two writes.
      const text =
        JSON.stringify({ type: "system", subtype: "init", apiKeySource: "none" }) +
        "\n" +
        JSON.stringify({ type: "result", subtype: "success", is_error: false, structured_output: { text: "café é" } });
      const bytes = Buffer.from(text, "utf8");
      const cut = bytes.indexOf(Buffer.from("é", "utf8")) + 1;
      process.stdout.write(bytes.subarray(0, cut));
      setTimeout(() => process.stdout.write(bytes.subarray(cut)), 20);
      return;
    }
    case "GARBAGE":
      process.stdout.write("not json at all");
      return;
    case "CRASH":
      process.stderr.write("boom");
      process.exit(3);
      return;
    default:
      return result({ subtype: "error_during_execution", is_error: true, result: "unknown mode" });
  }
});
