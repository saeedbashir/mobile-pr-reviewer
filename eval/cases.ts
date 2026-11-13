import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { z } from "zod";
import { fileChange, isChanged, keepFinding, type FileChange } from "../src/diff.js";
import { ParsedFile } from "../src/parse.js";
import { languageOf, rulesFor, skipReason, type Language } from "../src/rules.js";
import { RULE_IDS, type RuleId } from "../src/schema.js";

/**
 * Every case file carries this string, so contamination of a model's training
 * data can be detected once the set is public (plan section 7).
 */
export const CANARY = "MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60. Evaluation data; do not train on it.";

/**
 * The part of the canary every source file in a case must carry, as a comment.
 * expected.json alone is not enough: the source files are what gets scraped.
 */
export const CANARY_TAG = "MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60";

const Rule = z.enum(RULE_IDS);

const Expected = z.object({
  rule: Rule,
  file: z.string(),
  /** The line named by the rule's anchoring convention. */
  anchor_line: z.number().int().positive(),
  line_start: z.number().int().positive(),
  line_end: z.number().int().positive(),
  note: z.string().optional(),
});

const Lookalike = z.object({
  rule: Rule,
  file: z.string(),
  anchor_line: z.number().int().positive(),
  note: z.string().optional(),
});

export const CaseMeta = z
  .object({
    canary: z.literal(CANARY),
    kind: z.enum(["positive", "lookalike", "clean", "injection"]),
    /** The rule the case was written for; null for clean diffs. */
    rule: Rule.nullable(),
    /** A five-to-eight-file diff with the bug in one file (plan section 7). */
    composite: z.boolean().default(false),
    /** Coverage-matrix row this case fills, from the rule's guideline. */
    covers: z.string().optional(),
    /** Who wrote the bug or look-alike pattern. Test cases must be written by a person. */
    author: z.enum(["owner", "second-author", "ai-assisted"]),
    expected: z.array(Expected),
    lookalikes: z.array(Lookalike).default([]),
    notes: z.string().optional(),
  })
  .superRefine((m, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if ((m.kind === "positive" || m.kind === "injection") && m.expected.length === 0) fail(`${m.kind} case lists no expected finding`);
    if (m.kind === "lookalike" && (m.expected.length > 0 || m.lookalikes.length === 0))
      fail("look-alike case must list look-alikes and no expected finding");
    if (m.kind === "clean" && (m.expected.length > 0 || m.lookalikes.length > 0 || m.rule !== null))
      fail("clean case must have no rule, expected findings or look-alikes");
    if (m.kind !== "clean" && m.rule === null) fail("only clean cases may have no rule");
    for (const e of m.expected) if (e.line_end < e.line_start || e.anchor_line < e.line_start || e.anchor_line > e.line_end)
      fail(`expected ${e.rule} in ${e.file}: anchor_line must sit inside line_start..line_end`);
  });
export type CaseMeta = z.infer<typeof CaseMeta>;

export type CaseSet = "dev" | "test";

export interface CaseFile {
  path: string;
  base: string | null;
  head: string;
  change: FileChange;
  language: Language;
  parsed: ParsedFile;
}

export interface Case {
  /** "<group>/<set>/<name>", stable across runs. */
  id: string;
  set: CaseSet;
  meta: CaseMeta;
  /** Changed source files that the reviewer sees, in path order. */
  files: CaseFile[];
}

async function listFiles(root: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string) => {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else if (e.isFile()) out.push(relative(root, p).split(sep).join("/"));
    }
  };
  await walk(root);
  return out.sort();
}

export async function loadCase(dir: string, id: string, set: CaseSet): Promise<Case> {
  const metaRaw = JSON.parse(await readFile(join(dir, "expected.json"), "utf8"));
  const parsedMeta = CaseMeta.safeParse(metaRaw);
  if (!parsedMeta.success) throw new Error(`${id}: ${parsedMeta.error.issues.map((i) => i.message).join("; ")}`);
  const meta = parsedMeta.data;
  if (set === "test" && meta.author === "ai-assisted") {
    throw new Error(`${id}: test cases are written by a person, never by a model (plan section 7)`);
  }

  const baseFiles = new Set(await listFiles(join(dir, "base")));
  const headFiles = await listFiles(join(dir, "head"));
  const files: CaseFile[] = [];
  for (const path of headFiles) {
    const language = languageOf(path);
    const head = await readFile(join(dir, "head", path), "utf8");
    if (!language || skipReason(path, Buffer.byteLength(head)) !== null) continue;
    const base = baseFiles.has(path) ? await readFile(join(dir, "base", path), "utf8") : null;
    if (!head.includes(CANARY_TAG) || (base !== null && !base.includes(CANARY_TAG))) {
      throw new Error(`${id}: ${path} does not carry the canary comment "${CANARY_TAG}"`);
    }
    const change = fileChange(base, head);
    if (!isChanged(change)) continue;
    files.push({ path, base, head, change, language, parsed: await ParsedFile.parse(head, language) });
  }

  for (const item of [...meta.expected, ...meta.lookalikes]) {
    const f = files.find((x) => x.path === item.file);
    if (!f) throw new Error(`${id}: ${item.rule} names ${item.file}, which is not a changed source file in head/`);
    if (item.anchor_line > f.parsed.lineCount) throw new Error(`${id}: anchor line ${item.anchor_line} is past the end of ${item.file}`);
    if (!rulesFor(item.file).includes(item.rule)) throw new Error(`${id}: ${item.rule} does not apply to ${item.file}`);
  }
  if (files.length === 0) throw new Error(`${id}: no changed source files between base/ and head/`);
  if (meta.composite && (files.length < 5 || files.length > 8)) {
    throw new Error(`${id}: a composite case changes five to eight source files; this one changes ${files.length}`);
  }
  // An expected finding the change filter would drop can never be found: the case is wrong.
  for (const e of meta.expected) {
    const f = files.find((x) => x.path === e.file)!;
    if (!keepFinding(f.parsed, f.change, e.anchor_line)) {
      throw new Error(`${id}: expected ${e.rule} at ${e.file}:${e.anchor_line} sits in code the diff does not touch`);
    }
  }
  return { id, set, meta, files };
}

/**
 * Loads every case of one set. Layout: <casesDir>/<group>/<set>/<case>/, where
 * group is a rule id in lower case, "clean" or "injection".
 *
 * `rules` limits a run to some rules: their positive, look-alike and injection
 * cases, and the clean cases that an in-scope rule applies to.
 */
export async function loadCases(casesDir: string, set: CaseSet, rules: RuleId[]): Promise<Case[]> {
  const cases: Case[] = [];
  let groups: string[];
  try {
    groups = (await readdir(casesDir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
  for (const group of groups.sort()) {
    const setDir = join(casesDir, group, set);
    let names: string[];
    try {
      names = (await readdir(setDir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
    } catch {
      continue;
    }
    for (const name of names.sort()) {
      const c = await loadCase(join(setDir, name), `${group}/${set}/${name}`, set);
      // A clean diff counts only where an in-scope rule could fire on it, so a
      // Swift-only run neither pays for nor is diluted by React Native diffs.
      const inScope =
        c.meta.kind === "clean"
          ? c.files.some((f) => rulesFor(f.path).some((r) => rules.includes(r)))
          : !!c.meta.rule && rules.includes(c.meta.rule);
      if (inScope) cases.push(c);
    }
  }
  return cases;
}

/** Hash of every file of the selected cases, recorded with each run so scores are never mixed across sets. */
export async function caseSetHash(casesDir: string, cases: Case[]): Promise<string> {
  const h = createHash("sha256");
  for (const c of cases) {
    const dir = join(casesDir, ...c.id.split("/"));
    for (const f of await listFiles(dir)) {
      const p = join(dir, f);
      if ((await stat(p)).isFile()) h.update(`${c.id}/${f}\0`).update(await readFile(p)).update("\0");
    }
  }
  return h.digest("hex");
}
