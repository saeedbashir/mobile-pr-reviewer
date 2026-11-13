import { countLines } from "./parse.js";
import { rulesFor } from "./rules.js";
import type { ModelFinding } from "./schema.js";

/**
 * Stage 4 (plan section 4): deterministic checks on each finding. The model is
 * trusted for judgement only; whether the finding points at real code is code.
 */

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** Evidence shorter than this, ignoring whitespace, proves nothing ("self"). */
export const MIN_EVIDENCE_CHARS = 12;
/** How far outside the cited lines the evidence may sit. */
export const EVIDENCE_SLACK_LINES = 3;

/** Strips "12: " line-number prefixes in case the model copied them from the prompt. */
const stripLineNumbers = (s: string) => s.replace(/^\s*\d+: ?/gm, "");

/**
 * True if every non-empty line of the quote appears, trimmed, as a line of the
 * file. Used for the verifier, which may quote two places, such as a property
 * declaration and the closure that uses it. Requires at least one real line.
 */
export function quotedLinesInFile(quote: string, content: string, near?: { line_start: number; line_end: number }): boolean {
  const fileLines = content.split("\n").map((l) => l.trim());
  const lines = stripLineNumbers(quote)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && l !== "..." && l !== "…");
  // Each quoted line may be all or part of a file line.
  const found = (q: string, from = 0, to = fileLines.length) => fileLines.slice(from, to).some((l) => l.includes(q));
  if (!lines.every((q) => found(q))) return false;
  const substantial = lines.filter((l) => l.replace(/\s/g, "").length >= MIN_EVIDENCE_CHARS);
  if (!substantial.length) return false;
  if (!near) return true;
  // At least one substantial quoted line must sit at the finding, so a quote
  // from an unrelated method cannot confirm it.
  const from = Math.max(0, near.line_start - 1 - EVIDENCE_SLACK_LINES);
  const to = Math.min(fileLines.length, near.line_end + EVIDENCE_SLACK_LINES);
  return substantial.some((q) => found(q, from, to));
}

export function groundingError(f: ModelFinding, files: ReadonlyMap<string, string>): string | null {
  if (f.rule_id === "other") return null;
  const content = files.get(f.file);
  if (content === undefined) return `file "${f.file}" is not one of the files supplied`;
  if (!rulesFor(f.file).includes(f.rule_id)) return `rule ${f.rule_id} does not apply to ${f.file}`;
  const lines = countLines(content);
  if (f.line_start < 1 || f.line_end < f.line_start || f.line_end > lines) {
    return `lines ${f.line_start}-${f.line_end} are outside ${f.file}, which has ${lines} lines`;
  }
  const evidence = squash(stripLineNumbers(f.evidence));
  if (evidence.replace(/ /g, "").length < MIN_EVIDENCE_CHARS) return "evidence is too short to identify the code";
  if (!squash(content).includes(evidence)) return `evidence is not found in ${f.file}`;
  const from = Math.max(0, f.line_start - 1 - EVIDENCE_SLACK_LINES);
  const to = Math.min(lines, f.line_end + EVIDENCE_SLACK_LINES);
  const window = content.split("\n").slice(from, to).join("\n");
  if (!squash(window).includes(evidence)) {
    return `evidence is in ${f.file} but not at lines ${f.line_start}-${f.line_end}`;
  }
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
