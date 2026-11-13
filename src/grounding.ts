import { rulesFor } from "./rules.js";
import type { ModelFinding } from "./schema.js";

/**
 * Stage 4 (plan section 4): deterministic checks on each finding. The model is
 * trusted for judgement only; whether the finding points at real code is code.
 */

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** Strips "12: " line-number prefixes in case the model copied them from the prompt. */
const stripLineNumbers = (s: string) => s.replace(/^\s*\d+: ?/gm, "");

export function groundingError(f: ModelFinding, files: ReadonlyMap<string, string>): string | null {
  if (f.rule_id === "other") return null;
  const content = files.get(f.file);
  if (content === undefined) return `file "${f.file}" is not one of the files supplied`;
  if (!rulesFor(f.file).includes(f.rule_id)) return `rule ${f.rule_id} does not apply to ${f.file}`;
  const lines = content.split("\n").length;
  if (f.line_start < 1 || f.line_end < f.line_start || f.line_end > lines) {
    return `lines ${f.line_start}-${f.line_end} are outside ${f.file}, which has ${lines} lines`;
  }
  const evidence = squash(stripLineNumbers(f.evidence));
  if (!evidence) return "evidence is empty";
  if (!squash(content).includes(evidence)) return `evidence is not found in ${f.file}`;
  return null;
}

export interface Grounded {
  passed: ModelFinding[];
  failed: { finding: ModelFinding; error: string }[];
  /** rule_id "other": logged as candidates for new rules, never posted, never scored. */
  other: ModelFinding[];
}

export function ground(findings: ModelFinding[], files: ReadonlyMap<string, string>): Grounded {
  const out: Grounded = { passed: [], failed: [], other: [] };
  for (const f of findings) {
    if (f.rule_id === "other") {
      out.other.push(f);
      continue;
    }
    const error = groundingError(f, files);
    if (error) out.failed.push({ finding: f, error });
    else out.passed.push(f);
  }
  return out;
}

/** The single retry: the failed findings and the exact errors, sent back once. */
export function retryMessage(failed: Grounded["failed"]): string {
  const items = failed.map(({ finding, error }, i) => `${i + 1}. ${error}\n${JSON.stringify(finding)}`).join("\n\n");
  return `Some findings in your previous answer failed automatic checks. For each one below, either return it corrected (evidence copied exactly from the file, correct file and lines) or leave it out. Return only these corrected findings, not the ones that passed.\n\n${items}`;
}
