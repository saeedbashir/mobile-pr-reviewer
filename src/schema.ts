import { z } from "zod";

/**
 * The five version 1 rules (plan section 3). Provisional until the owner has
 * written a provenance note for each in milestone 0.
 */
export const RULE_IDS = [
  "SW-RETAIN-CYCLE",
  "IAP-TXN-LIFECYCLE",
  "IAP-UNVERIFIED-UNLOCK",
  "RN-EFFECT-CLEANUP",
  "RN-ASYNC-RACE",
  // Development only, not in version 1 (src/rules.ts): their rule files exist, but the Action refuses them until each has a test set.
  "SW-MAIN-THREAD",
  "SW-TASK-LIFETIME",
  "SW-SWIFTUI-OWNERSHIP",
  "ERR-SWALLOWED",
  "RN-SECRET-STORAGE",
] as const;

export type RuleId = (typeof RULE_IDS)[number];
export const isRuleId = (s: string): s is RuleId => (RULE_IDS as readonly string[]).includes(s);

/**
 * One finding as the model returns it. Flat on purpose.
 *
 * - No confidence field: nothing in the pipeline used it (plan section 8).
 * - `file` is returned by the model because the single-call configurations
 *   review several files at once. Grounding checks it names a supplied file.
 */
export const ModelFinding = z.object({
  rule_id: z.enum([...RULE_IDS, "other"]),
  /** Text when rule_id is "other", otherwise null. "other" findings are never posted. */
  rule_detail: z.string().nullable(),
  severity: z.enum(["high", "medium", "low"]),
  file: z.string(),
  line_start: z.number().int(),
  line_end: z.number().int(),
  /** Short stable label for the code shape, used to group false positives. */
  detected_pattern: z.string(),
  /** Code quoted from the file. Grounding checks it appears there. */
  evidence: z.string(),
  explanation: z.string(),
  suggested_fix: z.string(),
});
export type ModelFinding = z.infer<typeof ModelFinding>;

export const ModelOutput = z.object({ findings: z.array(ModelFinding) });
export type ModelOutput = z.infer<typeof ModelOutput>;

// Plan section 8 named a `verified` field added by the orchestrator. It is not
// needed: verifier configurations post only verified findings, and record the
// rejected ones separately (Outcome.rejectedByVerifier).

/** What the independent verifier returns for one finding (plan section 4, stage 7). */
export const VerifierOutput = z.object({
  confirmed: z.boolean(),
  /** Code quoted from the file that proves the defect; checked in code. Empty when rejected. */
  evidence: z.string(),
  reason: z.string(),
});
export type VerifierOutput = z.infer<typeof VerifierOutput>;

export function verifierJsonSchema(): string {
  const schema = z.toJSONSchema(VerifierOutput, { target: "draft-7" }) as Record<string, unknown>;
  delete schema.$schema;
  return JSON.stringify(schema);
}

/**
 * JSON Schema for `--json-schema`. The CLI validates with draft-07, and Zod
 * defaults to 2020-12, so the draft-07 target is set explicitly (plan section 5).
 */
export function modelOutputJsonSchema(): string {
  const schema = z.toJSONSchema(ModelOutput, { target: "draft-7" }) as Record<string, unknown>;
  delete schema.$schema;
  return JSON.stringify(schema);
}
