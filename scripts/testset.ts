/**
 * Helpers for the person writing the test set. No model calls.
 *
 *   npm run testset:checklist
 *       Every report clause and "Do not report" item of the version 1 rules,
 *       with how many test cases cover it so far.
 *
 *   npm run testset:new -- --rule SW-RETAIN-CYCLE --kind positive --covers "clause 3" --file App/Feed/FeedViewModel.swift [--name my-case]
 *       Creates eval/cases/<rule>/test/<name>/ with base/ and head/ copies of the
 *       file (each carrying the canary comment) and an expected.json to fill in.
 *       --kind is positive, lookalike or clean (clean takes no --rule). Leave out
 *       base/ for a new file by passing --new-file.
 *
 *   npm run testset:check
 *       Loads every test case the way the evaluation does, and lists what still
 *       needs filling in. The test set is ready to freeze when this prints no problems.
 *
 *   npm run testset:hash
 *       The hash of the whole test set, as every run records it. Publish it
 *       (docs/test-set-freeze.md) under a signed tag before the one run.
 *
 * Test cases are written by a person (plan section 7); the loader refuses
 * author "ai-assisted" in the test set. This script only creates empty files.
 */
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CANARY, CANARY_TAG, caseSetHash, loadCase, loadCases } from "../eval/cases.js";
import { languageOf, VERSION_1_RULES } from "../src/rules.js";
import { RULE_IDS, type RuleId } from "../src/schema.js";
import { arg } from "./args.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CASES = join(ROOT, "eval", "cases");
const lower = (r: string) => r.toLowerCase();

/** The numbered "Report when" clauses and the "Do not report" bullets of a rule file. */
async function ruleItems(rule: RuleId): Promise<{ report: string[]; notReport: string[] }> {
  const text = await readFile(join(ROOT, "rules", `${lower(rule)}.md`), "utf8");
  const section = (title: string) => {
    const m = text.split(/^## /m).find((s) => s.startsWith(title));
    return m ? m.split("\n").slice(1) : [];
  };
  return {
    report: section("Report when").filter((l) => /^\d+\.\s/.test(l)).map((l) => l.replace(/^\d+\.\s*/, "")),
    notReport: section("Do not report").filter((l) => l.startsWith("- ")).map((l) => l.slice(2)),
  };
}

/** Raw expected.json of every test case, even ones that do not load yet. */
async function rawTestCases(): Promise<{ id: string; dir: string; meta: Record<string, unknown> | null }[]> {
  const out: { id: string; dir: string; meta: Record<string, unknown> | null }[] = [];
  for (const group of existsSync(CASES) ? await readdir(CASES) : []) {
    const setDir = join(CASES, group, "test");
    if (!existsSync(setDir)) continue;
    for (const name of (await readdir(setDir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name)) {
      const dir = join(setDir, name);
      let meta: Record<string, unknown> | null = null;
      try {
        meta = JSON.parse(await readFile(join(dir, "expected.json"), "utf8"));
      } catch {
        /* reported by check */
      }
      out.push({ id: `${group}/test/${name}`, dir, meta });
    }
  }
  return out;
}

/** "clause 3" or "not 5" (several separated by commas) from a covers field. */
function coveredItems(covers: unknown): { report: number[]; notReport: number[] } {
  const s = typeof covers === "string" ? covers : "";
  return {
    report: [...s.matchAll(/clause\s+(\d+)/gi)].map((m) => Number(m[1])),
    notReport: [...s.matchAll(/not\s+(\d+)/gi)].map((m) => Number(m[1])),
  };
}

async function checklist(): Promise<void> {
  const cases = await rawTestCases();
  let total = 0;
  for (const rule of VERSION_1_RULES) {
    const { report, notReport } = await ruleItems(rule);
    const mine = cases.filter((c) => c.meta?.rule === rule);
    const count = (k: "report" | "notReport", i: number) => mine.filter((c) => coveredItems(c.meta?.covers)[k].includes(i)).length;
    console.log(`\n## ${rule}: ${mine.length} test case(s)\n`);
    console.log(`Positives: one case per clause, --kind positive --covers "clause N"`);
    report.forEach((t, i) => console.log(`  [${count("report", i + 1) ? "x" : " "}] clause ${i + 1}: ${t.slice(0, 110)}`));
    console.log(`Look-alikes: one case per item that could fool a reviewer, --kind lookalike --covers "not N"`);
    notReport.forEach((t, i) => console.log(`  [${count("notReport", i + 1) ? "x" : " "}] not ${i + 1}: ${t.slice(0, 110)}`));
    total += report.length + notReport.length;
  }
  const clean = cases.filter((c) => c.meta?.kind === "clean").length;
  console.log(`\nClean diffs (no bug, no look-alike; --kind clean): ${clean}. Aim for about 6, half Swift, half React Native.`);
  console.log(`${cases.length} test case(s) so far; ${total} items above.`);
}

async function newCase(): Promise<void> {
  const kind = arg("kind");
  if (!kind || !["positive", "lookalike", "clean"].includes(kind)) throw new Error("--kind must be positive, lookalike or clean");
  const rule = kind === "clean" ? null : (arg("rule") as RuleId | undefined);
  if (kind !== "clean" && (!rule || !(RULE_IDS as readonly string[]).includes(rule))) throw new Error(`--rule must be one of ${RULE_IDS.join(", ")}`);
  if (rule && !(VERSION_1_RULES as readonly string[]).includes(rule)) throw new Error(`${rule} is not a version 1 rule; the test set covers ${VERSION_1_RULES.join(", ")}`);
  const file = arg("file");
  if (!file || file.startsWith("/") || file.includes("..")) throw new Error("--file must be a relative path such as App/Feed/FeedViewModel.swift");
  const language = languageOf(file);
  if (!language) throw new Error(`${file}: not a Swift or TypeScript/JavaScript file`);
  const covers = arg("covers", kind === "clean" ? "clean diff" : undefined);
  if (!covers) throw new Error('--covers is required, such as "clause 3" or "not 5"');
  const group = rule ? lower(rule) : "clean";
  const name = arg("name", `${kind}-${covers.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase()}-${Date.now().toString(36)}`)!;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error("--name: lower-case letters, digits and hyphens");
  const dir = join(CASES, group, "test", name);
  if (existsSync(dir)) throw new Error(`${dir} already exists`);

  const canaryLine = `// ${CANARY_TAG}\n`;
  const sides = process.argv.includes("--new-file") ? ["head"] : ["base", "head"];
  for (const side of sides) {
    const p = join(dir, side, file);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, canaryLine);
  }
  const item = { rule, file, anchor_line: 1 };
  const meta = {
    canary: CANARY,
    kind,
    rule,
    composite: false,
    covers,
    author: "owner",
    expected: kind === "positive" ? [{ ...item, line_start: 1, line_end: 1 }] : [],
    lookalikes: kind === "lookalike" ? [item] : [],
    notes: "TODO: write base/ and head/, then set the line numbers above (head file lines) and delete this note.",
  };
  await writeFile(join(dir, "expected.json"), JSON.stringify(meta, null, 2) + "\n");
  console.log(`Created ${dir}`);
  console.log(sides.length === 2 ? `Write the code before the change in base/${file} and after it in head/${file}.` : `Write the new file in head/${file}.`);
  console.log("Keep the canary comment line anywhere in each file. Then run: npm run testset:check");
}

async function check(): Promise<void> {
  const problems: string[] = [];
  for (const c of await rawTestCases()) {
    if (!c.meta) {
      problems.push(`${c.id}: expected.json is missing or not valid JSON`);
      continue;
    }
    if (typeof c.meta.notes === "string" && c.meta.notes.startsWith("TODO")) problems.push(`${c.id}: still has the TODO note (set the line numbers, then delete it)`);
    try {
      // The loader refuses a case whose files do not differ, or whose expected
      // finding sits in code the diff does not touch (the change filter's test).
      await loadCase(c.dir, c.id, "test");
    } catch (e) {
      problems.push((e as Error).message);
    }
  }
  if (!problems.length) {
    const loaded = await loadCases(CASES, "test", [...VERSION_1_RULES]);
    const by = (k: string) => loaded.filter((c) => c.meta.kind === k).length;
    console.log(`${loaded.length} test case(s) load: ${by("positive")} positive, ${by("lookalike")} look-alike, ${by("clean")} clean.`);
  }
  if (problems.length) {
    console.log(`\n${problems.length} problem(s):`);
    for (const p of problems) console.log(`- ${p}`);
    process.exitCode = 1;
  } else {
    console.log("No problems. Run npm run testset:checklist to see what is still uncovered.");
  }
}

async function hash(): Promise<void> {
  const cases = await loadCases(CASES, "test", [...VERSION_1_RULES]);
  if (!cases.length) throw new Error("No test cases found under eval/cases/*/test/");
  console.log(`${await caseSetHash(CASES, cases)}  (${cases.length} cases, version 1 rules)`);
}

const cmd = process.argv[2];
if (cmd === "checklist") await checklist();
else if (cmd === "new") await newCase();
else if (cmd === "check") await check();
else if (cmd === "hash") await hash();
else throw new Error("usage: tsx scripts/testset.ts checklist | new | check | hash");
