import type { ModelUsage } from "./claude.js";

/**
 * Cost from token counts, because the CLI's total_cost_usd uses an unknown cost
 * basis for models it does not recognise (CLI 2.1.259 with claude-sonnet-5-5).
 *
 * US dollars per million tokens. Input, output and cache-read prices are from
 * Anthropic's published model table as cached on 3 November 2026. The table
 * gives no cache-write price; it is taken as 1.25 x input, the standard price
 * of a five-minute cache write, and marked as derived. Re-check before quoting
 * any cost publicly.
 */
export const PRICES: Record<string, { input: number; output: number; cacheWrite: number; cacheRead: number; derived: string[] }> = {
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1, derived: ["cacheWrite"] },
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2, derived: ["cacheWrite"] },
};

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
        u.cacheCreationInputTokens * p.cacheWrite +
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
      costUSD: 0,
      costBasis: u.costBasis,
    });
    t.inputTokens += u.inputTokens;
    t.outputTokens += u.outputTokens;
    t.cacheReadInputTokens += u.cacheReadInputTokens;
    t.cacheCreationInputTokens += u.cacheCreationInputTokens;
    t.costUSD += u.costUSD;
  }
  return into;
}

export const inputTokens = (u: Record<string, ModelUsage>) =>
  Object.values(u).reduce((a, x) => a + x.inputTokens + x.cacheCreationInputTokens + x.cacheReadInputTokens, 0);
