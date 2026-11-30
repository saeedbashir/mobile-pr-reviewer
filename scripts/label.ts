/**
 * Label the findings of a real-code window, one at a time, in the terminal.
 * No model calls. Run it in your own terminal (it reads single keys).
 *
 *   npm run label -- --window heldout
 *       Shows each distinct finding with the code around it, the model's
 *       explanation and a GitHub link, and asks for a label:
 *         t  true: the defect is real, at this place, as the rule defines it
 *         f  false: the code is correct, or the rule does not cover it
 *         p  plausible: real only under conditions the diff does not show
 *         s  skip for now      q  save and quit
 *       Labels are saved after every answer; run it again to carry on.
 *
 *   npm run label -- --window heldout --preview
 *       Prints every distinct finding without asking, to skim first.
 *
 *   npm run label -- --window heldout --summary
 *       Precision per rule from the labels so far, with 95% intervals.
 *
 * Reads eval/realworld/<repo>/<window>-B1-merged-*.json and the git-ignored
 * cache; writes eval/realworld/<window>-labels.json (rule, file, lines, label,
 * note: no source code).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { wilson } from "../eval/stats.js";
import { arg } from "./args.js";

const ROOT = join(import.meta.dirname, "..");
const RW = join(ROOT, "eval", "realworld");
const window = arg("window", "heldout")!;
if (!/^[a-z0-9-]+$/.test(window)) throw new Error("--window: lower-case letters, digits and hyphens");
const labelsFile = join(RW, `${window}-labels.json`);

interface Finding {
  repo: string;
  pr: number;
  sha: string;
  rule: string;
  file: string;
  line_start: number;
  line_end: number;
  explanation: string;
  evidence: string;
  fix: string;
  /** Same rule, file and evidence: one defect seen in several pull requests. */
  key: string;
  alsoIn: number[];
}
type Label = "true" | "false" | "plausible";
interface Saved {
  key: string;
  repo: string;
  pr: number;
  rule: string;
  file: string;
  line_start: number;
  line_end: number;
  also_in: number[];
  label: Label;
  note?: string;
  labeller: string;
  at: string;
  /** The first label and note, kept when a review changed either one. */
  original?: { label: Label; note?: string };
  revised_at?: string;
  reviewed_by?: string;
  reviewed_at?: string;
}

/** The structured findings in a raw CLI output (one JSON event per line). */
function rawFindings(path: string): Record<string, unknown>[] {
  if (!existsSync(path)) return [];
  const out: Record<string, unknown>[] = [];
  for (const line of readFileSync(path, "utf8").split("\n")) {
    try {
      const o = JSON.parse(line);
      const fs = o?.type === "result" ? o.structured_output?.findings : null;
      if (Array.isArray(fs)) out.push(...fs);
    } catch {
      /* not an event */
    }
  }
  return out;
}

function collect(): Finding[] {
  const found: Finding[] = [];
  for (const dir of readdirSync(RW, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== "cache")) {
    for (const name of readdirSync(join(RW, dir.name)).filter((n) => n.startsWith(`${window}-B1-merged`) && n.endsWith(".json"))) {
      const data = JSON.parse(readFileSync(join(RW, dir.name, name), "utf8"));
      const repo: string = data.summary.repo;
      const tag = name.replace(/^.*?-merged(-before-\d{4}-\d{2}-\d{2})?/, "").replace(/\.json$/, "");
      for (const row of data.pull_requests as Record<string, unknown>[]) {
        const fs = (row.findings_in_changed_constructs as { rule: string; file: string; line_start: number; line_end: number }[] | undefined) ?? [];
        if (!fs.length) continue;
        const rawDir = join(RW, "cache", "raw", repo.replace("/", "__"), `${row.number}-merged-B1${tag}`);
        const raws = existsSync(rawDir) ? readdirSync(rawDir).flatMap((f) => rawFindings(join(rawDir, f))) : [];
        for (const f of fs) {
          const r = raws.find((x) => x.rule_id === f.rule && x.file === f.file && x.line_start === f.line_start) ?? {};
          const evidence = String(r.evidence ?? "");
          const key = `${repo}|${f.rule}|${f.file}|${evidence.replace(/\s+/g, " ").trim() || f.line_start}`;
          const same = found.find((x) => x.key === key);
          if (same) {
            same.alsoIn.push(row.number as number);
            continue;
          }
          found.push({
            repo,
            pr: row.number as number,
            sha: row.sha as string,
            rule: f.rule,
            file: f.file,
            line_start: f.line_start,
            line_end: f.line_end,
            explanation: String(r.explanation ?? "(explanation not found in the raw output)"),
            evidence,
            fix: String(r.suggested_fix ?? ""),
            key,
            alsoIn: [],
          });
        }
      }
    }
  }
  return found.sort((a, b) => a.repo.localeCompare(b.repo) || a.pr - b.pr);
}

const load = (): Saved[] => (existsSync(labelsFile) ? JSON.parse(readFileSync(labelsFile, "utf8")).labels : []);
const DEFAULT_NOTE = "One label per distinct finding (same rule, file and quoted evidence). The labeller field says who labelled each one.";
const save = (labels: Saved[]) => {
  // Keep a note already in the file: it may record how the labels were made and reviewed.
  const note: string = existsSync(labelsFile) ? (JSON.parse(readFileSync(labelsFile, "utf8")).note ?? DEFAULT_NOTE) : DEFAULT_NOTE;
  writeFileSync(labelsFile, JSON.stringify({ window, note, labels }, null, 2) + "\n");
};

function context(f: Finding): string {
  const path = join(RW, "cache", f.repo.replace("/", "__"), f.sha, f.file);
  if (!existsSync(path)) return "  (source not in the cache; use the link)";
  const lines = readFileSync(path, "utf8").split("\n");
  const from = Math.max(1, f.line_start - 12);
  const to = Math.min(lines.length, f.line_end + 12);
  const out: string[] = [];
  for (let n = from; n <= to; n++) {
    const mark = n >= f.line_start && n <= f.line_end ? ">" : " ";
    out.push(`${mark}${String(n).padStart(5)}  ${lines[n - 1]}`);
  }
  return out.join("\n");
}

function show(f: Finding, position: string): void {
  console.log("\n" + "=".repeat(100));
  console.log(`[${position}] ${f.rule}  ${f.repo} #${f.pr}${f.alsoIn.length ? ` (also in #${f.alsoIn.join(", #")})` : ""}`);
  console.log(`https://github.com/${f.repo}/blob/${f.sha}/${f.file}#L${f.line_start}-L${f.line_end}`);
  console.log(`https://github.com/${f.repo}/pull/${f.pr}/files`);
  console.log(`\n${f.file}:${f.line_start}-${f.line_end}\n${context(f)}\n`);
  console.log(`Says: ${f.explanation}`);
  if (f.fix) console.log(`Fix:  ${f.fix}`);
}

function summary(): void {
  const labels = load();
  const total = collect().length;
  const by = [...new Set(labels.map((l) => l.labeller))].join(", ");
  console.log(`${labels.length} of ${total} distinct findings labelled${by ? ` (labeller: ${by})` : ""}.\n`);
  console.log("| Rule | True | Plausible | False | Precision, true / (true + false) | 95% interval | Counting plausible as false |");
  console.log("|---|---|---|---|---|---|---|");
  for (const rule of [...new Set(labels.map((l) => l.rule))].sort()) {
    const ls = labels.filter((l) => l.rule === rule);
    const t = ls.filter((l) => l.label === "true").length;
    const p = ls.filter((l) => l.label === "plausible").length;
    const f = ls.filter((l) => l.label === "false").length;
    const pct = (k: number, n: number) => (n ? `${((100 * k) / n).toFixed(0)}%` : "n/a");
    const ci = t + f ? wilson(t, t + f) : null;
    const ciText = ci ? `${(100 * ci.low).toFixed(0)}% to ${(100 * ci.high).toFixed(0)}%` : "n/a";
    console.log(`| ${rule} | ${t} | ${p} | ${f} | ${pct(t, t + f)} | ${ciText} | ${pct(t, t + p + f)} |`);
  }
}

async function labelLoop(): Promise<void> {
  if (!process.stdin.isTTY) throw new Error("Run this in your own terminal: it reads one key per answer.");
  const all = collect();
  const labels = load();
  const todo = all.filter((f) => !labels.some((l) => l.key === f.key));
  console.log(`${all.length} distinct findings, ${labels.length} labelled, ${todo.length} to go.\n`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q: string) => new Promise<string>((res) => rl.question(q, res));
  for (const [i, f] of todo.entries()) {
    show(f, `${i + 1}/${todo.length}`);
    let a = "";
    while (!["t", "f", "p", "s", "q"].includes(a)) a = (await ask("\n[t]rue  [f]alse  [p]lausible  [s]kip  [q]uit > ")).trim().toLowerCase();
    if (a === "q") break;
    if (a === "s") continue;
    const label: Label = a === "t" ? "true" : a === "f" ? "false" : "plausible";
    const note = (await ask("Note (optional, Enter to skip) > ")).trim();
    labels.push({
      key: f.key,
      repo: f.repo,
      pr: f.pr,
      rule: f.rule,
      file: f.file,
      line_start: f.line_start,
      line_end: f.line_end,
      also_in: f.alsoIn,
      label,
      ...(note ? { note } : {}),
      labeller: "owner",
      at: new Date().toISOString(),
    });
    save(labels);
  }
  rl.close();
  console.log(`\nSaved ${labels.length} label(s) to ${labelsFile}. See the numbers: npm run label -- --window ${window} --summary`);
}

if (process.argv.includes("--summary")) summary();
else if (process.argv.includes("--preview")) {
  const all = collect();
  all.forEach((f, i) => show(f, `${i + 1}/${all.length}`));
}
else await labelLoop();
