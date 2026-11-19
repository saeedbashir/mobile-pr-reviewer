import { diffLines } from "diff";
import type { Construct, ParsedFile } from "./parse.js";

/** What a pull request did to one file, in terms of the new (head) file. */
export interface FileChange {
  /** Head lines that were added or changed, 1-based. */
  added: Set<number>;
  /**
   * Places where base lines were removed. `afterHeadLine` is the head line the
   * removal follows (0 = before the first line). `baseStart`/`baseEnd` are the
   * removed lines in the base file, which posting needs for left-side comments.
   */
  /** `firstRemoved` is the first removed line that is not blank or a comment. */
  deletions: { afterHeadLine: number; baseStart: number; baseEnd: number; firstRemoved: string }[];
  isNewFile: boolean;
}

const lineCount = (value: string) => {
  if (value === "") return 0;
  const n = value.split("\n").length;
  return value.endsWith("\n") ? n - 1 : n;
};

export function fileChange(base: string | null, head: string): FileChange {
  const change: FileChange = { added: new Set(), deletions: [], isNewFile: base === null };
  if (base === null) {
    for (let i = 1; i <= lineCount(head); i++) change.added.add(i);
    return change;
  }
  let headLine = 0;
  let baseLine = 0;
  for (const part of diffLines(base, head)) {
    const n = part.count ?? lineCount(part.value);
    if (part.added) {
      for (let i = 1; i <= n; i++) change.added.add(headLine + i);
      headLine += n;
    } else if (part.removed) {
      const code = part.value.split("\n").find((l) => l.trim() && !/^\s*(\/\/|\/\*|\*)/.test(l)) ?? "";
      change.deletions.push({ afterHeadLine: headLine, baseStart: baseLine + 1, baseEnd: baseLine + n, firstRemoved: code });
      baseLine += n;
    } else {
      headLine += n;
      baseLine += n;
    }
  }
  return change;
}

export const isChanged = (c: FileChange) => c.added.size > 0 || c.deletions.length > 0;

/**
 * True if the pull request added, changed or deleted any line inside the
 * construct (plan section 4). A removal counts when the lines on both sides of
 * it, in the head file, are inside the construct, so removing the cleanup
 * return just before an effect's closing brace touches the effect.
 */
export function constructTouched(construct: Construct, change: FileChange): boolean {
  for (const line of change.added) if (line >= construct.startLine && line <= construct.endLine) return true;
  // A switch case has no closing brace, so removing its last statement leaves
  // the removal exactly on its boundary; that still belongs to the case, unless
  // what was removed is a whole following case (it starts with a case label).
  return change.deletions.some((d) => {
    if (d.afterHeadLine >= construct.startLine && d.afterHeadLine <= construct.endLine - 1) return true;
    return OPEN_ENDED.has(construct.kind) && d.afterHeadLine === construct.endLine && !CASE_LABEL.test(d.firstRemoved);
  });
}

/** Constructs that end with their last statement rather than a closing brace. */
const OPEN_ENDED = new Set(["switch_entry", "switch_case", "switch_default"]);
const CASE_LABEL = /^\s*(case\b|default\b|@unknown\s+default\b)/;

/**
 * Stage 5: keep a finding when the pull request touched its innermost
 * construct (plan section 4).
 *
 * One extension, for removals only: when that construct starts on the
 * finding's line (a closure the line creates), a line removed from the code
 * that owns it also counts. That keeps a removed cleanup return in an effect
 * whose listener callback spans lines, without counting every unrelated edit
 * elsewhere in the enclosing function, which would report old bugs as new.
 * Shared by the pipeline and the scorer, so a rescore applies the current rule.
 */
export function keepFinding(parsed: ParsedFile, change: FileChange, line: number): boolean {
  const [inner, ...owners] = parsed.filterChain(line);
  if (inner && constructTouched(inner, change)) return true;
  // Pure removals only: an edited line is a removal followed by an addition at
  // the same place, and an edit elsewhere in the owner must not count.
  const removalsOnly: FileChange = {
    ...change,
    added: new Set(),
    deletions: change.deletions.filter((d) => !change.added.has(d.afterHeadLine + 1)),
  };
  return owners.some((c) => constructTouched(c, removalsOnly));
}

/**
 * A finding is in changed code if its first line is (keepFinding), or if one of its
 * own lines, up to 15, was added by the change and is in changed code. A finding that
 * starts one line early, in an unchanged nested construct such as a callback on the line
 * above, is then not mistaken for a pre-existing one.
 */
export function keepFindingRange(parsed: ParsedFile, change: FileChange, start: number, end: number): boolean {
  if (keepFinding(parsed, change, start)) return true;
  for (let l = start + 1; l <= Math.min(end, start + 14); l++) {
    if (change.added.has(l) && keepFinding(parsed, change, l)) return true;
  }
  return false;
}

/** Compact description for the prompt, e.g. "3-7, 12" and removals "after 20". */
export function describeChange(change: FileChange): { changed: string; removedAfter: string } {
  const lines = [...change.added].sort((a, b) => a - b);
  const ranges: string[] = [];
  for (let i = 0; i < lines.length; ) {
    let j = i;
    while (j + 1 < lines.length && lines[j + 1] === lines[j]! + 1) j++;
    ranges.push(lines[i] === lines[j] ? `${lines[i]}` : `${lines[i]}-${lines[j]}`);
    i = j + 1;
  }
  return {
    changed: ranges.join(", "),
    removedAfter: [...new Set(change.deletions.map((d) => d.afterHeadLine))].join(", "),
  };
}

/**
 * Parses `git diff --name-status -z`: paths exactly as stored, so names with
 * non-ASCII characters or tabs are not quoted or split. Deletions are dropped.
 * A rename or copy carries the path it came from as `oldPath`.
 */
export function parseNameStatusZ(out: string): { status: string; oldPath: string; path: string }[] {
  const fields = out.split("\0");
  const files: { status: string; oldPath: string; path: string }[] = [];
  for (let i = 0; i < fields.length; ) {
    const status = fields[i++];
    if (!status) continue;
    if (/^[RC]/.test(status)) {
      const oldPath = fields[i++] ?? "";
      const path = fields[i++] ?? "";
      if (path) files.push({ status, oldPath, path });
    } else {
      const path = fields[i++] ?? "";
      if (path) files.push({ status, oldPath: path, path });
    }
  }
  return files.filter((f) => !f.status.startsWith("D"));
}
