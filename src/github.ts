import { createHash } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import type { FileChange } from "./diff.js";
import type { ParsedFile } from "./parse.js";
import type { ModelFinding } from "./schema.js";

/**
 * Posting to GitHub (plan section 4, stages 6 and 8). Pure helpers first, then
 * a small REST client. The client only ever receives the GitHub token; the
 * Claude CLI never does (see childEnv in claude.ts).
 */

export interface PostFile {
  path: string;
  head: string;
  change: FileChange;
  parsed: ParsedFile;
}

// ---------------------------------------------------------------- fingerprints

const normalise = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Rule, file, and the construct holding the finding, identified by its kind,
 * name and the normalised text of its first line. Neither the anchor line the
 * model chose nor its quote is used, because both vary between runs; line
 * numbers are not used because they shift between pushes. Two findings of one
 * rule in one construct therefore share a fingerprint, and only one is posted.
 */
export function fingerprint(f: ModelFinding, file: PostFile): string {
  const construct = file.parsed.constructAt(f.line_start);
  const lines = file.head.split("\n");
  const first = normalise(lines[construct.startLine - 1] ?? "");
  const owner = `${construct.kind}:${construct.name ?? ""}:${construct.kind === "file" ? "" : first}`;
  return createHash("sha256").update([f.rule_id, f.file, owner].join("\u0000")).digest("hex").slice(0, 16);
}

export const FP_MARKER = (fp: string) => `<!-- mpr:fp=${fp} -->`;
export const readFingerprints = (bodies: string[]) =>
  new Set(bodies.flatMap((b) => [...b.matchAll(/<!-- mpr:fp=([0-9a-f]{16}) -->/g)].map((m) => m[1]!)));

export const SUMMARY_MARKER = "<!-- mpr:summary -->";
export const LAST_MARKER = (sha: string) => `<!-- mpr:last=${sha} -->`;

/**
 * Lists carried from one run to the next, compressed and base64-encoded, so no
 * path can break out of the comment and a long list stays far below GitHub's
 * 65,536-character comment limit.
 */
const encodeList = (key: string, items: unknown[]) =>
  items.length ? `<!-- mpr:${key}=${deflateRawSync(Buffer.from(JSON.stringify(items))).toString("base64")} -->` : "";
function decodeList<T>(value: string | undefined): T[] {
  if (!value) return [];
  try {
    const v = JSON.parse(inflateRawSync(Buffer.from(value, "base64")).toString("utf8")) as unknown;
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
}

/** Files to review again on the next run: over the file cap, failed, or with findings held back. */
export const PENDING_MARKER = (paths: string[]) => encodeList("pending", paths);
/** Earlier findings known to be gone, kept so they stay listed and do not count as standing. */
export type Gone = { fp: string; path: string; rule: string };
export const GONE_MARKER = (gone: Gone[]) => encodeList("gone", gone);

/**
 * The summary's header: the summary marker on the first line, then marker
 * lines only. Markers are read from the header and nowhere else, so text later
 * in the summary (a file name, say) cannot plant one.
 */
function header(body: string): Map<string, string> {
  const lines = body.split("\n");
  const out = new Map<string, string>();
  if (lines[0] !== SUMMARY_MARKER) return out;
  for (const line of lines.slice(1)) {
    const m = line.match(/^<!-- mpr:([a-z]+)=([A-Za-z0-9+/=]+) -->$/);
    if (!m) break;
    out.set(m[1]!, m[2]!);
  }
  return out;
}
export const readLastReviewed = (body: string) => {
  const v = header(body).get("last");
  return v && /^[0-9a-f]{7,40}$/.test(v) ? v : null;
};
export const readPending = (body: string) => decodeList<unknown>(header(body).get("pending")).filter((x): x is string => typeof x === "string");
export const readGone = (body: string) =>
  decodeList<Gone>(header(body).get("gone")).filter((g) => g && typeof g.fp === "string" && typeof g.path === "string" && typeof g.rule === "string");

/** In a grouped comment: the other files its findings are in (not the file it is posted on). */
export const GROUP_FILES_MARKER = (paths: string[]) => encodeList("files", paths);
export const readGroupFiles = (body: string) =>
  decodeList<unknown>(body.match(/<!-- mpr:files=([A-Za-z0-9+/=]+) -->/)?.[1]).filter((x): x is string => typeof x === "string");

/** A path as it appears in the summary: shown as code, with nothing that could become markup. */
export const shownPath = (p: string) => p.replace(/[<>`]/g, "_");

// ---------------------------------------------------------------- what is posted

/**
 * Free text written by the model is posted under the bot's name, so links and
 * mentions are neutralised and suggestion blocks (one-click apply) are turned
 * into plain code blocks (plan section 6).
 */
export function sanitise(text: string): string {
  // Any fence opening a suggestion block, with backticks or tildes of any length.
  const noSuggestions = text.replace(/(`{3,}|~{3,})[ \t]*suggestion\b/gi, "$1text");
  return splitCode(noSuggestions)
    .parts.map(({ code, text: t }) =>
      code
        ? // GitHub shows code literally, so `<` stays `<` (an escape would show as "&lt;").
          // Links are still removed; mentions in code notify no one.
          removeLinks(t)
        : removeLinks(t.replace(/</g, "&lt;")).replace(/(^|[^\w`])@([A-Za-z0-9-]+)/g, "$1@\u200b$2"),
    )
    .join("");
}

/** No links of any kind: Markdown links first, so their URL is not half-replaced by the bare-link rule. */
const removeLinks = (t: string) =>
  t
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\b(https?:)?\/\/[^\s)]+/gi, "[link removed]")
    .replace(/(^|[^\w/])\/\/[^\s)]+/g, "$1[link removed]")
    .replace(/\bwww\.[^\s)]+/gi, "[link removed]");

/**
 * Splits Markdown into code (fenced blocks, and inline code spans on one line)
 * and prose, and says how to close a fence left open at the end. Only what
 * GitHub also treats as code is marked as code: fences indented 0 to 3 spaces,
 * closed by the same character at least as long; a span's backticks not escaped.
 * Anything it is unsure of is prose, where HTML is escaped.
 */
export function splitCode(text: string): { parts: { code: boolean; text: string }[]; close: string | null } {
  const parts: { code: boolean; text: string }[] = [];
  const add = (code: boolean, t: string) => {
    if (!t) return;
    const last = parts.at(-1);
    if (last && last.code === code) last.text += t;
    else parts.push({ code, text: t });
  };
  let open: { ch: string; len: number } | null = null;
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    if (open) {
      const m = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*\n?$/);
      add(true, line);
      if (m && m[1]![0] === open.ch && m[1]!.length >= open.len) open = null;
      continue;
    }
    const m = line.match(/^ {0,3}(`{3,}|~{3,})(.*)/);
    // A backtick fence's info string cannot contain a backtick.
    if (m && !(m[1]![0] === "`" && m[2]!.includes("`"))) {
      open = { ch: m[1]![0]!, len: m[1]!.length };
      add(true, line);
      continue;
    }
    let rest = line;
    const span = /(?<![\\`])(`+)(?!`)([^\n]*?[^`\n])\1(?!`)/;
    for (let s = rest.match(span); s; s = rest.match(span)) {
      add(false, rest.slice(0, s.index));
      add(true, s[0]);
      rest = rest.slice(s.index! + s[0].length);
    }
    add(false, rest);
  }
  return { parts, close: open ? open.ch.repeat(open.len) : null };
}

const SECRET_PATTERNS: RegExp[] = [
  /\bsk-ant-[A-Za-z0-9_-]{10,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
];

/** Stage 8: nothing that looks like a credential is posted, even if it was in the reviewed code. */
export function redactSecrets(text: string): { text: string; redacted: number } {
  let redacted = 0;
  let out = text;
  for (const p of SECRET_PATTERNS) {
    out = out.replace(p, () => {
      redacted++;
      return "[redacted]";
    });
  }
  return { text: out, redacted };
}

/** An in-code suppression: `mpr-ignore RULE-ID` on the anchor line or the line above it. */
export function suppressed(f: ModelFinding, file: PostFile): boolean {
  const lines = file.head.split("\n");
  const near = [lines[f.line_start - 1] ?? "", lines[f.line_start - 2] ?? ""];
  return near.some((l) => new RegExp(`mpr-ignore\\s+${f.rule_id.replace(/-/g, "\\-")}\\b`).test(l));
}

const SEVERITY_ORDER = { low: 0, medium: 1, high: 2 } as const;
export const atLeast = (f: ModelFinding, min: keyof typeof SEVERITY_ORDER) => SEVERITY_ORDER[f.severity] >= SEVERITY_ORDER[min];

/**
 * Splits findings into what gets its own comment (`units`, in their original order) and,
 * for a rule with `groupAt` or more findings, the others its lead comment stands for.
 * The lead is the most severe, the first of equals. `groupAt` 0 turns grouping off.
 */
export function groupBySameRule<T extends { f: Pick<ModelFinding, "rule_id" | "severity"> }>(
  items: T[],
  groupAt: number,
): { units: T[]; members: Map<T, T[]> } {
  const rank = { high: 2, medium: 1, low: 0 } as const;
  const sameRule = new Map<string, T[]>();
  for (const item of items) sameRule.set(item.f.rule_id, [...(sameRule.get(item.f.rule_id) ?? []), item]);
  const units: T[] = [];
  const members = new Map<T, T[]>();
  for (const item of items) {
    const group = sameRule.get(item.f.rule_id)!;
    if (groupAt < 1 || group.length < groupAt) {
      units.push(item);
      continue;
    }
    const lead = group.reduce((a, b) => (rank[b.f.severity] > rank[a.f.severity] ? b : a));
    if (item === lead) {
      units.push(lead);
      members.set(lead, group.filter((g) => g !== lead));
    }
  }
  return { units, members };
}

/** Other findings of the same rule that one comment stands for (see `group_threshold`). */
export interface GroupedFinding {
  file: string;
  line: number;
  fp: string;
}

export function commentBody(f: ModelFinding, fp: string, note?: string, also: GroupedFinding[] = []): string {
  // Only the model's text is sanitised; the footer is ours, so its HTML must render, not show as "&lt;sub>".
  const model = [`**${f.rule_id}** (${f.severity})${note ? ` · ${note}` : ""}`, "", f.explanation, "", `Suggested fix: ${f.suggested_fix}`];
  const group = also.length
    ? [
        "",
        `**The same rule found ${also.length} more in this pull request.** One comment covers them all; each needs the same kind of fix:`,
        ...also.map((g) => `- \`${shownPath(g.file)}:${g.line}\``),
      ]
    : [];
  const footer = `<sub>mobile-pr-reviewer · suppress with \`mpr-ignore ${f.rule_id}\` on the flagged line</sub>`;
  // Every grouped finding's fingerprint is carried, so none of them is posted again on a later push.
  const markers = [fp, ...also.map((g) => g.fp)].map(FP_MARKER).join("\n");
  let text = redactSecrets(sanitise(model.join("\n"))).text;
  // An unclosed fence in the model's text would swallow everything after it, footer included.
  // It is closed with the same character and length that opened it (``` does not close ~~~ or ````).
  const close = splitCode(text).close;
  if (close) text += `\n${close}`;
  // A grouped comment names the files its other findings are in, so a later run can tell
  // whether all of them were reviewed again before calling the comment gone.
  const otherFiles = [...new Set(also.map((g) => g.file))].filter((p) => p !== f.file);
  return `${text}${group.join("\n")}\n\n${footer}\n${markers}${otherFiles.length ? `\n${GROUP_FILES_MARKER(otherFiles)}` : ""}`;
}

// ---------------------------------------------------------------- where it is posted

/** Lines GitHub shows in the diff on the new side: changed lines and three lines of context. */
export function rightSideLines(change: FileChange, lineCount: number, context = 3): Set<number> {
  const out = new Set<number>();
  const around = (l: number) => {
    for (let i = Math.max(1, l - context); i <= Math.min(lineCount, l + context); i++) out.add(i);
  };
  for (const l of change.added) around(l);
  for (const d of change.deletions) {
    if (d.afterHeadLine >= 1) around(d.afterHeadLine);
    if (d.afterHeadLine + 1 <= lineCount) around(d.afterHeadLine + 1);
  }
  return out;
}

export type Placement =
  | { kind: "line"; line: number; side: "RIGHT"; note?: string }
  | { kind: "line"; line: number; side: "LEFT"; note: string }
  | { kind: "file"; note: string };

/**
 * The order plan section 4 sets: the anchor line if it is in the diff; else
 * the nearest changed line in the same construct, naming the anchor; else the
 * first removed line of that construct, on the old side; else a file-level
 * comment. (The summary is the last resort, used by the caller when GitHub
 * refuses even a file-level comment.)
 */
export function placementCandidates(f: ModelFinding, file: PostFile): Placement[] {
  const out: Placement[] = [];
  const right = rightSideLines(file.change, file.parsed.lineCount);
  if (right.has(f.line_start)) out.push({ kind: "line", line: f.line_start, side: "RIGHT" });
  const chain = file.parsed.filterChain(f.line_start).filter((c) => c.kind !== "file");
  const inner = chain[0];
  if (inner) {
    const changed = [...file.change.added].filter((l) => l >= inner.startLine && l <= inner.endLine);
    if (changed.length) {
      const nearest = changed.reduce((a, b) => (Math.abs(b - f.line_start) < Math.abs(a - f.line_start) ? b : a));
      if (nearest !== f.line_start) out.push({ kind: "line", line: nearest, side: "RIGHT", note: `about line ${f.line_start}` });
    }
    for (const c of chain) {
      // Same boundary as the change filter: inside the construct, not after its closing line.
      const d = file.change.deletions.find((x) => x.afterHeadLine >= c.startLine && x.afterHeadLine <= c.endLine - 1);
      if (d) {
        out.push({ kind: "line", line: d.baseStart, side: "LEFT", note: `a removed line; the finding is about line ${f.line_start}` });
        break;
      }
    }
  }
  out.push({ kind: "file", note: `line ${f.line_start}` });
  return out;
}

// ---------------------------------------------------------------- REST client

/** Network errors that happen before a request is sent (no connection was made), so a retry cannot duplicate it. */
function neverSent(e: unknown): boolean {
  const code = String((e as { cause?: { code?: unknown } })?.cause?.code ?? (e as { code?: unknown })?.code ?? "");
  return ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"].includes(code);
}

export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{
  status: number;
  json: () => Promise<unknown>;
  text: () => Promise<string>;
  headers?: { get?: (k: string) => string | null };
}>;

export class GitHub {
  constructor(
    private readonly token: string,
    readonly repo: string,
    private readonly fetchImpl: Fetch = fetch as unknown as Fetch,
    private readonly api = "https://api.github.com",
    private readonly maxWaitMs = 60_000,
  ) {}

  private async request(method: string, path: string, body?: unknown): Promise<{ status: number; data: unknown }> {
    for (let attempt = 1; ; attempt++) {
      let r: Awaited<ReturnType<Fetch>>;
      try {
        r = await this.fetchImpl(`${this.api}${path}`, {
          method,
          headers: {
            authorization: `Bearer ${this.token}`,
            accept: "application/vnd.github+json",
            "x-github-api-version": "2022-11-28",
            "content-type": "application/json",
            "user-agent": "mobile-pr-reviewer",
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      } catch (e) {
        // A network failure. Retried, so one dropped connection does not throw away a review
        // already paid for; a POST only when the request cannot have reached GitHub.
        if (attempt < 4 && (method !== "POST" || neverSent(e))) {
          await new Promise((res) => setTimeout(res, Math.min(500 * 2 ** attempt, this.maxWaitMs)));
          continue;
        }
        throw e;
      }
      const header = (k: string) => r.headers?.get?.(k) ?? null;
      const limited = r.status === 429 || (r.status === 403 && (header("retry-after") !== null || header("x-ratelimit-remaining") === "0"));
      // A POST that failed with 5xx may still have been applied, so it is not repeated.
      const retryable = limited || (r.status >= 500 && method !== "POST");
      if (retryable && attempt < 4) {
        const after = Number(header("retry-after"));
        const reset = Number(header("x-ratelimit-reset"));
        // The reset time only matters when GitHub says the limit is spent; it is
        // sent on every response, so using it otherwise would stall a plain 5xx retry.
        const exhausted = limited && header("x-ratelimit-remaining") === "0";
        const wait =
          Number.isFinite(after) && after > 0
            ? after * 1000
            : exhausted && Number.isFinite(reset) && reset > 0
              ? reset * 1000 - Date.now()
              : 500 * 2 ** attempt;
        await new Promise((res) => setTimeout(res, Math.min(Math.max(wait, 0), this.maxWaitMs)));
        continue;
      }
      const text = await r.text();
      const parse = () => {
        try {
          return text ? (JSON.parse(text) as unknown) : null;
        } catch {
          return text;
        }
      };
      return { status: r.status, data: parse() };
    }
  }

  private async paginate(path: string): Promise<Record<string, unknown>[]> {
    const out: Record<string, unknown>[] = [];
    for (let page = 1; page <= 30; page++) {
      const r = await this.request("GET", `${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
      if (r.status !== 200 || !Array.isArray(r.data)) throw new Error(`GET ${path} failed: ${r.status}`);
      out.push(...(r.data as Record<string, unknown>[]));
      if ((r.data as unknown[]).length < 100) break;
    }
    return out;
  }

  private static author = (c: Record<string, unknown>) => String((c.user as { login?: unknown } | undefined)?.login ?? "");

  /** Inline review comments with their authors. Markers count only from the bot's own comments. */
  reviewComments = async (pr: number) =>
    (await this.paginate(`/repos/${this.repo}/pulls/${pr}/comments`)).map((c) => ({
      body: String(c.body ?? ""),
      login: GitHub.author(c),
      path: String(c.path ?? ""),
    }));

  issueComments = async (pr: number) =>
    (await this.paginate(`/repos/${this.repo}/issues/${pr}/comments`)).map((c) => ({
      id: Number(c.id),
      body: String(c.body ?? ""),
      login: GitHub.author(c),
    }));

  /** Tries each placement in order; returns which one GitHub accepted, or null. */
  async postFindingComment(pr: number, commit: string, path: string, body: string, placements: Placement[]): Promise<Placement | null> {
    for (const p of placements) {
      const payload =
        p.kind === "file"
          ? { commit_id: commit, path, subject_type: "file", body: `${p.note ? `(${p.note}) ` : ""}${body}` }
          : { commit_id: commit, path, line: p.line, side: p.side, body: p.note ? `(${p.note}) ${body}` : body };
      const r = await this.request("POST", `/repos/${this.repo}/pulls/${pr}/comments`, payload);
      if (r.status === 201) return p;
      if (r.status !== 422) throw new Error(`posting a review comment failed: ${r.status}`);
    }
    return null;
  }

  /** Writes the summary and returns the login GitHub recorded as its author. */
  async upsertSummary(pr: number, body: string, botLogin: string): Promise<string | null> {
    const existing = (await this.issueComments(pr)).find((c) => c.login === botLogin && c.body.startsWith(SUMMARY_MARKER));
    const r = existing
      ? await this.request("PATCH", `/repos/${this.repo}/issues/comments/${existing.id}`, { body })
      : await this.request("POST", `/repos/${this.repo}/issues/${pr}/comments`, { body });
    if (r.status !== 200 && r.status !== 201) throw new Error(`writing the summary failed: ${r.status}`);
    return (r.data as { user?: { login?: string } } | null)?.user?.login ?? null;
  }

  async checkRun(headSha: string, conclusion: "success" | "neutral", title: string, summary: string): Promise<void> {
    const r = await this.request("POST", `/repos/${this.repo}/check-runs`, {
      name: "mobile-pr-reviewer",
      head_sha: headSha,
      status: "completed",
      conclusion,
      output: { title, summary: summary.slice(0, 60_000) },
    });
    if (r.status !== 201) throw new Error(`writing the check failed: ${r.status}`);
  }
}
