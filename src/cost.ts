import type { ModelUsage } from "./claude.js";

/**
 * Cost from token counts, because the CLI's total_cost_usd uses an unknown cost
 * basis for models it does not recognise (CLI 2.1.259 with claude-sonnet-5-5).
 *
 * US dollars per million tokens. Input, output and cache-read prices are from
 * Anthropic's published model table as cached on 3 November 2026. The table
 * gives no cache-write prices; they are derived at the standard 1.25 x input
 * for a five-minute write and 2 x input for a one-hour write. The CLI's own
 * calls were seen writing one-hour cache entries. Re-check before quoting
 * any cost publicly.
 */
export const PRICES: Record<
  string,
  { input: number; output: number; cacheWrite5m: number; cacheWrite1h: number; cacheRead: number; derived: string[] }
> = {
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite5m: 2.5, cacheWrite1h: 4, cacheRead: 0.1, derived: ["cacheWrite5m", "cacheWrite1h"] },
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite5m: 5, cacheWrite1h: 8, cacheRead: 0.2, derived: ["cacheWrite5m", "cacheWrite1h"] },
};

/** Where the prices came from, recorded with every cost figure. */
export const PRICES_SOURCE =
  "Input, output and cache-read prices: Anthropic's model table in the Claude API reference bundled with Claude Code, cached 2026-11-03. Cache writes derived at the standard 1.25x (five-minute) and 2x (one-hour) of input.";

export const PRICES_AS_OF = "2026-11-03";

export interface Cost {
  usd: number;
  /** Models in the usage that have no price here, so their tokens are not counted. */
  unpriced: string[];
}

export function costFromUsage(usage: Record<string, ModelUsage>): Cost {
  let usd = 0;
  const unpriced: string[] = [];
  for (const [model, u] of Object.entries(usage)) {
    const p = PRICES[model];
    if (!p) {
      unpriced.push(model);
      continue;
    }
    usd +=
      (u.inputTokens * p.input +
        u.outputTokens * p.output +
        (u.cacheCreationInputTokens - (u.cacheCreation1hInputTokens ?? 0)) * p.cacheWrite5m +
        (u.cacheCreation1hInputTokens ?? 0) * p.cacheWrite1h +
        u.cacheReadInputTokens * p.cacheRead) /
      1_000_000;
  }
  return { usd, unpriced };
}

export function addUsage(into: Record<string, ModelUsage>, from: Record<string, ModelUsage>) {
  for (const [model, u] of Object.entries(from)) {
    const t = (into[model] ??= {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
      cacheCreation1hInputTokens: 0,
      costUSD: 0,
      costBasis: u.costBasis,
    });
    t.inputTokens += u.inputTokens;
    t.outputTokens += u.outputTokens;
    t.cacheReadInputTokens += u.cacheReadInputTokens;
    t.cacheCreationInputTokens += u.cacheCreationInputTokens;
    t.cacheCreation1hInputTokens += u.cacheCreation1hInputTokens ?? 0;
    t.costUSD += u.costUSD;
  }
  return into;
}

export const inputTokens = (u: Record<string, ModelUsage>) =>
  Object.values(u).reduce((a, x) => a + x.inputTokens + x.cacheCreationInputTokens + x.cacheReadInputTokens, 0);

/** Input and output tokens together: what the per-run cap counts. */
export const allTokens = (u: Record<string, ModelUsage>) => inputTokens(u) + Object.values(u).reduce((a, x) => a + x.outputTokens, 0);
