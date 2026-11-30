/** One review, exactly as both bug-fix tests run it: the Action's file selection, settings and limits. */
import { join } from "node:path";
import { cliVersion, parseAuthMode } from "../src/claude.js";
import { VERSION_1_RULES } from "../src/rules.js";
import { ACTION_DEFAULTS as D, type ReviewJob } from "../eval/bugfix-run.js";
import type { Case } from "../eval/cases.js";
import { runConfig, type Outcome } from "../eval/configs.js";
import { git, selectAt } from "./bugfix-repo.js";
import { localCopy, ROOT } from "./bugfix-store.js";

const rules = [...VERSION_1_RULES];

/** The settings a run records, which must be identical for it to resume. `list` is the frozen list's hash. */
export async function reviewSettings(list: string): Promise<Record<string, unknown>> {
  const frozen = (await git(ROOT, ["rev-parse", "refs/tags/v2-rules-frozen^{commit}"])).trim();
  return { ...D, mode: parseAuthMode(process.env.MPR_AUTH_MODE), rules, cli: await cliVersion(), list, frozen_at: frozen };
}

/** Null when GitHub no longer has the code. */
export async function review({ target, repeat, attempt }: ReviewJob): Promise<{ outcome: Outcome; raw: string[] } | null> {
  const dir = await localCopy(target.repo, [target.base, target.head]);
  if (!dir) return null;
  const { files } = await selectAt(dir, target.base, target.head, rules, D.max_files);
  const c = { id: target.id, set: "test", meta: { expected: [], lookalikes: [] }, files } as unknown as Case;
  return runConfig(D.config, c, repeat, attempt, {
    mode: parseAuthMode(process.env.MPR_AUTH_MODE),
    model: D.model,
    effort: D.effort,
    maxBudgetUsdPerCall: D.max_budget_usd_per_call,
    timeoutMs: D.timeout_ms,
    rulesDir: join(ROOT, "rules"),
    rules,
    innerConcurrency: 4,
    tokenBudget: { limit: D.max_run_tokens, used: 0 },
    keepPartial: true,
  });
}
