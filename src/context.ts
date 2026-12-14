import { randomBytes } from "node:crypto";
import { languageOf, skipReason } from "./rules.js";
import type { ModelFinding } from "./schema.js";

/**
 * The context check (docs/adr/0012-context-check.md). For one finding, code in
 * the Action, not the model, picks excerpts from other files of the same
 * commit: definitions of what the flagged lines call, and places that use the
 * type or component the finding sits in. The model never gets a tool; it only
 * reads what this module chose.
 */

/** One line of a search hit. */
export interface Hit {
  path: string;
  line: number;
  text: string;
}

/** Read-only access to the reviewed commit. */
export interface CodeSource {
  /** Lines containing this whole word, in Swift, TypeScript and JavaScript files at the reviewed commit. */
  grep(word: string): Promise<Hit[]>;
  read(path: string): Promise<string | null>;
}

export interface Excerpt {
  path: string;
  /** 1-based, inclusive. */
  from: number;
  to: number;
  why: string;
  text: string;
}

export interface ContextLimits {
  maxSymbols: number;
  maxDefinitionsPerSymbol: number;
  maxUsages: number;
  maxLinesPerExcerpt: number;
  maxChars: number;
}

export const CONTEXT_LIMITS: ContextLimits = {
  maxSymbols: 6,
  maxDefinitionsPerSymbol: 2,
  maxUsages: 3,
  maxLinesPerExcerpt: 50,
  maxChars: 24_000,
};

/** Names that are language or framework plumbing: their definitions never settle a finding. */
const STOP = new Set(
  `if else for while switch case return guard let var func class struct enum protocol actor extension import try await async throw throws catch
  self Self super init deinit nil true false some any in is as where defer do repeat break continue fallthrough static private public internal fileprivate open final
  function const new typeof instanceof void delete this null undefined export default from of yield interface type implements extends
  print debugPrint fatalError precondition assert dispatch Task DispatchQueue main async sync weak unowned String Int Double Float Bool Array Dictionary Set Data URL Date Error Result Optional
  console log warn error info JSON Promise then finally resolve reject setTimeout clearTimeout setInterval clearInterval Object Math Number Boolean Map
  useState useEffect useLayoutEffect useCallback useMemo useRef useContext useReducer useFocusEffect setState require
  NotificationCenter default addObserver removeObserver sink store assign Timer scheduledTimer invalidate`.split(/\s+/),
);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whether this line declares `name`, for the language of `path`. */
export function declares(path: string, text: string, name: string): boolean {
  const n = escape(name);
  if (languageOf(path) === "swift") {
    return new RegExp(`\\b(func|class|struct|enum|protocol|actor|typealias|var|let|extension)\\s+${n}\\b`).test(text);
  }
  return [
    `\\bfunction\\s*\\*?\\s*${n}\\b`,
    `\\b(const|let|var)\\s+${n}\\s*[=:]`,
    `\\b(class|interface|enum|type)\\s+${n}\\b`,
    `^\\s*(?:(?:public|private|protected|static|async|readonly|override|export)\\s+)*${n}\\s*(?:<[^>]*>)?\\s*\\(.*\\)\\s*(?::[^=]*)?\\{\\s*$`,
    `^\\s*${n}\\s*:\\s*(?:async\\s+)?(?:function\\b|\\(|[A-Za-z_]\\w*\\s*=>)`,
    `^\\s*${n}\\s*=\\s*(?:async\\s+)?\\(`,
  ].some((p) => new RegExp(p).test(text));
}

/** Removes string literals and line comments, roughly, so braces inside them are not counted. */
const codeOnly = (line: string) =>
  line
    .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""')
    .replace(/\/\/.*$/, "");

/**
 * The last line of the block that starts on line `start` (0-based), by brace
 * counting. If no brace opens within three lines, a few lines are taken.
 */
export function blockEnd(lines: string[], start: number, maxLines: number): number {
  let depth = 0;
  let opened = false;
  for (let i = start; i < lines.length && i < start + maxLines; i++) {
    for (const ch of codeOnly(lines[i]!)) {
      if (ch === "{") {
        depth++;
        opened = true;
      } else if (ch === "}") depth--;
    }
    if (opened && depth <= 0) return i;
    if (!opened && i >= start + 2) return Math.min(lines.length - 1, start + 7);
  }
  return Math.min(lines.length - 1, start + maxLines - 1);
}

/** The type (Swift) or component or function (TypeScript) whose block contains line `at` (1-based). */
export function ownerOf(path: string, content: string, at: number): string | null {
  const lines = content.split("\n");
  const swift = languageOf(path) === "swift";
  const pattern = swift
    ? /^\s*(?:@\w+(?:\([^)]*\))?\s+)*(?:(?:public|private|fileprivate|internal|open|final)\s+)*(?:class|struct|actor|enum|extension)\s+([A-Z]\w*)/
    : /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s+([A-Z_a-z]\w*)|(?:const|let)\s+([A-Z_a-z]\w*)\s*[=:]|class\s+([A-Z]\w*))/;
  for (let i = Math.min(at - 1, lines.length - 1); i >= 0; i--) {
    const m = lines[i]!.match(pattern);
    if (!m) continue;
    const name = m[1] ?? m[2] ?? m[3];
    if (name && blockEnd(lines, i, 5000) >= at - 1) return name;
  }
  return null;
}

/** Functions the flagged lines call and, for Swift, the types they name, in order of appearance. */
export function symbolsOf(f: ModelFinding, content: string): string[] {
  const lines = content.split("\n");
  const region = [...lines.slice(Math.max(0, f.line_start - 1), f.line_end), f.evidence].join("\n");
  const found: string[] = [];
  const add = (s: string) => {
    if (s.length > 2 && !STOP.has(s) && !found.includes(s)) found.push(s);
  };
  for (const m of region.matchAll(/([A-Za-z_]\w*)\s*(?:<[^<>()\n]*>)?\s*\(/g)) add(m[1]!);
  if (languageOf(f.file) === "swift") for (const m of region.matchAll(/\b([A-Z][A-Za-z0-9_]+)\b/g)) add(m[1]!);
  // Names this file declares are already in front of the model.
  return found.filter((s) => !lines.some((l) => declares(f.file, l, s)));
}

const sharedPrefix = (a: string, b: string) => {
  const x = a.split("/");
  const y = b.split("/");
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  return i;
};

const reviewable = (path: string) => languageOf(path) !== null && skipReason(path, 0) === null;

/**
 * Excerpts for one finding: definitions of what its lines call, then places
 * that use its enclosing type or component. Files nearer the finding come
 * first. Never throws: a failed search gives fewer excerpts, not a failed check.
 */
export async function gatherContext(f: ModelFinding, content: string, src: CodeSource, limits: ContextLimits = CONTEXT_LIMITS): Promise<Excerpt[]> {
  const out: Excerpt[] = [];
  let chars = 0;
  const cache = new Map<string, string[] | null>();
  const linesOf = async (path: string) => {
    if (!cache.has(path)) cache.set(path, (await src.read(path).catch(() => null))?.split("\n") ?? null);
    return cache.get(path)!;
  };
  const overlaps = (path: string, from: number, to: number) => out.some((e) => e.path === path && from <= e.to && to >= e.from);
  const push = async (path: string, from: number, to: number, why: string) => {
    const lines = await linesOf(path);
    if (!lines) return false;
    // A final newline is not a line of code.
    to = Math.min(to, lines.at(-1) === "" ? lines.length - 1 : lines.length);
    if (overlaps(path, from, to)) return false;
    const text = lines.slice(from - 1, to).join("\n");
    if (chars + text.length > limits.maxChars) return false;
    chars += text.length;
    out.push({ path, from, to, why, text });
    return true;
  };
  const search = async (word: string) => (await src.grep(word).catch(() => [] as Hit[])).filter((h) => h.path !== f.file && reviewable(h.path));
  const nearest = (hits: Hit[]) => [...hits].sort((a, b) => sharedPrefix(b.path, f.file) - sharedPrefix(a.path, f.file) || a.path.localeCompare(b.path) || a.line - b.line);

  for (const name of symbolsOf(f, content).slice(0, limits.maxSymbols)) {
    const defs = nearest((await search(name)).filter((h) => declares(h.path, h.text, name)));
    let taken = 0;
    for (const d of defs) {
      if (taken >= limits.maxDefinitionsPerSymbol) break;
      const lines = await linesOf(d.path);
      if (!lines) continue;
      const end = blockEnd(lines, d.line - 1, limits.maxLinesPerExcerpt) + 1;
      if (await push(d.path, d.line, end, `definition of ${name}`)) taken++;
    }
  }

  const owner = ownerOf(f.file, content, f.line_start);
  if (owner && !STOP.has(owner)) {
    const uses = nearest((await search(owner)).filter((h) => !declares(h.path, h.text, owner) && !/^\s*import\b/.test(h.text)));
    let taken = 0;
    for (const u of uses) {
      if (taken >= limits.maxUsages) break;
      if (await push(u.path, Math.max(1, u.line - 5), u.line + 5, `a place that uses ${owner}, the type or component the finding is in`)) taken++;
    }
  }
  return out;
}

/** Excerpts for the model, each in a tag whose name carries a fresh nonce. */
export function renderExcerpts(excerpts: Excerpt[], nonce = randomBytes(6).toString("hex")): { text: string; tag: string } {
  const tag = `context-${nonce}`;
  const safe = (s: string) => s.replace(/[<>"&]/g, (c) => `&#${c.charCodeAt(0)};`);
  const blocks = excerpts.map((e) => {
    const numbered = e.text
      .split("\n")
      .map((l, i) => `${e.from + i}: ${l}`)
      .join("\n");
    return `<${tag} path="${safe(e.path)}" lines="${e.from}-${e.to}" why="${safe(e.why)}">\n${numbered}\n</${tag}>`;
  });
  return { text: blocks.join("\n\n"), tag };
}

/** Lines of `git grep` output on one commit, as hits. Pure, for tests. */
export function parseGrep(out: string, sha: string): Hit[] {
  const hits: Hit[] = [];
  for (const line of out.split("\n")) {
    if (!line.startsWith(`${sha}:`)) continue;
    const m = line.slice(sha.length + 1).match(/^(.*?):(\d+):(.*)$/);
    if (m) hits.push({ path: m[1]!, line: Number(m[2]), text: m[3]! });
  }
  return hits;
}

const PATHSPECS = ["*.swift", "*.ts", "*.tsx", "*.js", "*.jsx", ":(exclude)**/node_modules/**", ":(exclude)**/Pods/**"];

/**
 * A CodeSource over one commit, through a git runner that the caller limits to
 * read-only commands. The runner returns stdout, or null when git exits non-zero
 * (git grep does when nothing matches).
 */
export function gitSource(git: (args: string[]) => Promise<string | null>, sha: string): CodeSource {
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`not a commit id: ${sha}`);
  return {
    async grep(word) {
      if (!/^[A-Za-z_]\w*$/.test(word)) return [];
      const out = await git(["grep", "-n", "-I", "-w", "-F", "-e", word, sha, "--", ...PATHSPECS]);
      return out ? parseGrep(out, sha).slice(0, 400) : [];
    },
    async read(path) {
      return git(["show", `${sha}:${path}`]);
    },
  };
}
