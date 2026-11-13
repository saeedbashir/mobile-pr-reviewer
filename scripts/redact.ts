/**
 * Keeps machine details out of committed recordings: local paths, the list of
 * the developer's own skills, commands, agents, plugins and MCP servers. Only
 * what the tests and the documents rely on is kept.
 */
const INIT_KEEP = ["type", "subtype", "apiKeySource", "model", "tools", "permissionMode", "claude_code_version"];

export function redactEvent(e: Record<string, unknown>): Record<string, unknown> {
  if (e.type === "system" && e.subtype === "init") {
    const out: Record<string, unknown> = {};
    for (const k of INIT_KEEP) if (k in e) out[k] = e[k];
    for (const k of ["mcp_servers", "skills", "slash_commands", "agents", "plugins"]) {
      if (Array.isArray(e[k])) out[`${k}_count`] = (e[k] as unknown[]).length;
    }
    out.memory_paths_present = !!e.memory_paths;
    return out;
  }
  if (e.type === "result") {
    const { session_id: _s, uuid: _u, ...rest } = e;
    return rest;
  }
  return { type: e.type, subtype: e.subtype };
}

/** Redacts newline-delimited stream-json output, keeping its line structure. */
export function redactStream(stdout: string): string {
  return stdout
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => {
      try {
        return JSON.stringify(redactEvent(JSON.parse(l) as Record<string, unknown>));
      } catch {
        return l;
      }
    })
    .join("\n")
    .concat("\n");
}
