import type { CaseFile } from "../eval/cases.js";
import { fileChange, isChanged } from "./diff.js";
import { ParsedFile } from "./parse.js";
import { languageOf, rulesFor, skipReason } from "./rules.js";
import type { RuleId } from "./schema.js";

/** Files whose purchase code makes them the first to review when a pull request is over the cap. */
const PURCHASE_HINT = /finishTransaction|Transaction\.(updates|unfinished|currentEntitlements)|SKPaymentQueue|react-native-iap|expo-iap|purchaseUpdatedListener/;

export interface Selection {
  files: CaseFile[];
  skipped: { path: string; reason: string }[];
  overCap: string[];
}

/**
 * Which changed files one review reads, and which it leaves out. Shared by the
 * Action and the bug-fix test, so the test measures what the Action does.
 */
export async function selectFiles(
  prFiles: { status: string; oldPath: string; path: string }[],
  o: {
    rules: RuleId[];
    maxFiles: number;
    head: (path: string) => string | null;
    base: (path: string) => string | null;
    /** On a re-review, whether this file needs another look. */
    include?: (path: string) => boolean;
  },
): Promise<Selection> {
  const out: Selection = { files: [], skipped: [], overCap: [] };
  const candidates: { path: string; oldPath: string; status: string; head: string }[] = [];
  for (const f of prFiles) {
    if (!languageOf(f.path) || !rulesFor(f.path).some((r) => o.rules.includes(r))) continue;
    if (o.include && !o.include(f.path)) continue;
    const head = o.head(f.path);
    if (head === null) continue;
    const reason = skipReason(f.path, Buffer.byteLength(head));
    if (reason) {
      out.skipped.push({ path: f.path, reason });
      continue;
    }
    candidates.push({ ...f, head });
  }
  candidates.sort((a, b) => Number(PURCHASE_HINT.test(b.head)) - Number(PURCHASE_HINT.test(a.head)));
  for (const f of candidates) {
    if (out.files.length >= o.maxFiles) {
      out.overCap.push(f.path);
      continue;
    }
    const base = f.status.startsWith("A") ? null : o.base(f.oldPath);
    const change = fileChange(base, f.head);
    if (!isChanged(change)) continue;
    const language = languageOf(f.path)!;
    out.files.push({ path: f.path, base, head: f.head, change, language, parsed: await ParsedFile.parse(f.head, language) });
  }
  return out;
}
