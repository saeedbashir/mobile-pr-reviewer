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
  deletions: { afterHeadLine: number; baseStart: number; baseEnd: number }[];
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
      change.deletions.push({ afterHeadLine: headLine, baseStart: baseLine + 1, baseEnd: baseLine + n });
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
  return change.deletions.some((d) => d.afterHeadLine >= construct.startLine && d.afterHeadLine + 1 <= construct.endLine);
}

/**
 * Stage 5: keep a finding when the pull request touched its construct or, for
 * a construct that starts on the finding's line, the code that owns it.
 * Shared by the pipeline and the scorer, so a rescore applies the current rule.
 */
export function keepFinding(parsed: ParsedFile, change: FileChange, line: number): boolean {
  return parsed.filterChain(line).some((c) => constructTouched(c, change));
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
