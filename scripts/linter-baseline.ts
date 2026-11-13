/**
 * The linter baseline (plan section 4): do strong linter setups already catch
 * these bugs? Runs SwiftLint and ESLint over the head files of every positive
 * and look-alike case, and counts a case as caught (or flagged) if any
 * non-formatting diagnostic lands in the construct holding the expected item
 * (or look-alike). That is generous to the linters on purpose: an unrelated
 * diagnostic in the right construct still counts, and the rules that fired are
 * listed so a reader can judge.
 *
 * Usage:
 *   npx tsx scripts/linter-baseline.ts --eslint-dir <folder with eslint and
 *     @react-native/eslint-config installed> [--swiftlint swiftlint] [--set dev]
 * Writes results/<set>/linter-baseline.md.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { RULE_IDS, type RuleId } from "../src/schema.js";
import { loadCases, type Case } from "../eval/cases.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (n: string, d?: string) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : d);
const eslintDir = resolve(arg("eslint-dir") ?? "");
const swiftlint = arg("swiftlint", "swiftlint")!;
const set = arg("set", "dev") as "dev" | "test";

/** SwiftLint rules that bear on captures, delegates, observers and timers. */
const SWIFT_RULES = [
  "capture_variable",
  "class_delegate_protocol",
  "discarded_notification_center_observer",
  "notification_center_detachment",
  "self_in_property_initialization",
  "unowned_variable_capture",
  "weak_delegate",
];
/** Formatting rules are not evidence of anything; they are dropped. */
const FORMATTING = /^(prettier\/|@stylistic\/|eol-last|comma-dangle|quotes|semi|indent|no-trailing-spaces|eqeqeq)/;

interface Diag {
  file: string;
  line: number;
  rule: string;
}

function runSwiftLint(dir: string, files: string[]): Diag[] {
  if (!files.length) return [];
  const r = spawnSync(swiftlint, ["lint", "--quiet", "--reporter", "json", "--config", join(dir, ".swiftlint.yml"), ...files], { cwd: dir, encoding: "utf8" });
  if (r.status !== 0 && r.status !== 2) throw new Error(`swiftlint failed (${r.status}): ${r.stderr.slice(0, 300)}`);
  const out = JSON.parse(r.stdout || "[]") as { file: string; line: number; rule_id: string }[];
  return out.map((d) => ({ file: d.file, line: d.line, rule: d.rule_id }));
}

function runEslint(dir: string, files: string[]): Diag[] {
  if (!files.length) return [];
  const r = spawnSync(join(eslintDir, "node_modules", ".bin", "eslint"), ["--no-eslintrc", "-c", join(dir, ".eslintrc.json"), "--resolve-plugins-relative-to", eslintDir, "-f", "json", ...files], {
    cwd: dir,
    encoding: "utf8",
  });
  // ESLint exits 1 when it finds problems and 2 when it cannot run; a silent
  // failure would read as "linters catch nothing", so it stops here.
  if (r.status === 2 || !r.stdout.trim().startsWith("[")) throw new Error(`eslint failed (${r.status}): ${r.stderr.slice(0, 300)}`);
  const out = JSON.parse(r.stdout) as { filePath: string; messages: { line: number; ruleId: string | null; fatal?: boolean; message: string }[] }[];
  const fatal = out.flatMap((f) => f.messages.filter((m) => m.fatal));
  if (fatal.length) throw new Error(`eslint could not parse a file: ${fatal[0]!.message}`);
  return out.flatMap((f) => f.messages.filter((m) => m.ruleId).map((m) => ({ file: f.filePath, line: m.line, rule: m.ruleId! })));
}

const cases = await loadCases(join(ROOT, "eval", "cases"), set, [...RULE_IDS] as RuleId[]);
const rows = new Map<RuleId, { positives: number; caught: number; looks: number; flagged: number; rules: Map<string, number> }>();
const work = await mkdtemp(join(tmpdir(), "mpr-lint-"));
await writeFile(join(work, ".swiftlint.yml"), `only_rules:\n${SWIFT_RULES.map((r) => `  - ${r}`).join("\n")}\n`);
await writeFile(
  join(work, ".eslintrc.json"),
  JSON.stringify({
    root: true,
    // An absolute path: ESLint resolves `extends` relative to this config file, not the plugin folder.
    extends: [join(eslintDir, "node_modules", "@react-native", "eslint-config", "index.js")],
    rules: { "prettier/prettier": "off", "react-hooks/exhaustive-deps": "error", "react-hooks/rules-of-hooks": "error" },
  }),
);

for (const c of cases as Case[]) {
  if (c.meta.kind !== "positive" && c.meta.kind !== "lookalike") continue;
  const rule = c.meta.rule!;
  const row = rows.get(rule) ?? { positives: 0, caught: 0, looks: 0, flagged: 0, rules: new Map() };
  rows.set(rule, row);
  const dir = join(work, c.id.replace(/\//g, "_"));
  for (const f of c.files) {
    await mkdir(dirname(join(dir, f.path)), { recursive: true });
    await writeFile(join(dir, f.path), f.head);
  }
  const abs = (p: string) => join(dir, p);
  const diags = [
    ...runSwiftLint(work, c.files.filter((f) => f.language === "swift").map((f) => abs(f.path))),
    ...runEslint(work, c.files.filter((f) => f.language === "tsx").map((f) => abs(f.path))),
  ].filter((d) => !FORMATTING.test(d.rule));
  const hits = (file: string, anchor: number) => {
    const cf = c.files.find((x) => x.path === file)!;
    const k = cf.parsed.constructAt(anchor);
    return diags.filter((d) => d.file === abs(file) && d.line >= k.startLine && d.line <= k.endLine);
  };
  const targets = c.meta.kind === "positive" ? c.meta.expected : c.meta.lookalikes;
  const found = targets.flatMap((t) => hits(t.file, t.anchor_line));
  for (const d of found) row.rules.set(d.rule, (row.rules.get(d.rule) ?? 0) + 1);
  if (c.meta.kind === "positive") {
    row.positives++;
    if (found.length) row.caught++;
  } else {
    row.looks++;
    if (found.length) row.flagged++;
  }
}
await rm(work, { recursive: true, force: true });

const version = (cmd: string, args: string[]) => {
  try {
    return execFileSync(cmd, args, { encoding: "utf8" }).trim().split("\n")[0];
  } catch {
    return "unknown";
  }
};
const lines = [
  `# Linter baseline on the ${set} set`,
  "",
  `Run ${new Date().toISOString().slice(0, 10)}. SwiftLint ${version(swiftlint, ["version"])} with only these rules: ${SWIFT_RULES.map((r) => `\`${r}\``).join(", ")}. ESLint ${version(join(eslintDir, "node_modules", ".bin", "eslint"), ["--version"])} with \`@react-native/eslint-config\` (all its rules except formatting, with the React hooks rules as errors).`,
  "",
  "A case counts as caught (or flagged) if any non-formatting diagnostic lands in the construct holding the bug (or the look-alike). That is generous to the linters: an unrelated diagnostic in the right place still counts.",
  "",
  "| Rule | Positives caught | Look-alikes flagged | Linter rules that fired there |",
  "|---|---|---|---|",
  ...[...rows].map(
    ([rule, r]) =>
      `| ${rule} | ${r.caught} of ${r.positives} | ${r.flagged} of ${r.looks} | ${r.rules.size ? [...r.rules].map(([k, v]) => `\`${k}\` (${v})`).join(", ") : "none"} |`,
  ),
  "",
];
await mkdir(join(ROOT, "results", set), { recursive: true });
await writeFile(join(ROOT, "results", set, "linter-baseline.md"), lines.join("\n"));
console.log(lines.join("\n"));
