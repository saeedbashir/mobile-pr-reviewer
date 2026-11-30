/**
 * Checks screened cases and freezes the list (protocol sections 3 to 5). No
 * model calls, and the Action is never run.
 *
 *   npm run bugfix:cases -- verify   Checks the screening records, and every case against GitHub and its git history.
 *   npm run bugfix:cases -- sheet    Fixes the owner's sample. Done once, when screening is complete and verified.
 *   npm run bugfix:cases -- check    The owner checks each item, in their own terminal.
 *   npm run bugfix:cases -- freeze   Writes cases.json and prints the hash to sign. Refuses while anything is open.
 *
 * Files, in eval/bugfix/: screening.json is the decisions for each rule, in
 * candidate order (eval/bugfix-records.ts). The quotes behind each decision
 * stay in the git-ignored cache. verdicts.jsonl is only ever added to.
 */
import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { listHash } from "../eval/bugfix.js";
import {
  caseId, casesOf, decisionId, makeSheet, ownerCheck, screeningProblems, Verdict, type FullCase, type Sheet, type ToCheck,
} from "../eval/bugfix-records.js";
import { languageOf, VERSION_1_RULES } from "../src/rules.js";
import { requireFreeze, type Freeze } from "./bugfix-git.js";
import { caseProblems, git, isAncestor } from "./bugfix-repo.js";
import { askNote, askOwner, CASES_TAG, loadScreening, localCopy, OUT, Quotes, quotesPath, readJson, ROOT, writeJson, type FrozenCase, type Screened } from "./bugfix-store.js";
import { ghJson } from "./github.js";

const VERIFIED = join(OUT, "verified.json");
const SHEET = join(OUT, "sheet.json");
const VERDICTS = join(OUT, "verdicts.jsonl");

type Verified = Record<string, { hash: string; original_merged_at: string; files: FrozenCase["files"] }>;
interface Pull {
  number: number;
  merged_at: string | null;
  head: { sha: string };
  base: { sha: string; repo: { full_name: string } };
}

const allCases = (s: Screened): FullCase[] => VERSION_1_RULES.flatMap((r) => casesOf(r, s[r] ?? []));

function stop(problems: string[]): void {
  if (!problems.length) return;
  for (const p of problems) console.error(`- ${p}`);
  throw new Error(`${problems.length} problem(s), listed above`);
}

/** Every changed source file with git's hash of it before and after. Added files have an all-zero hash before. */
async function fileHashes(dir: string, c: FullCase): Promise<FrozenCase["files"]> {
  // Renames are not followed here, so each entry is one path.
  const out = (await git(dir, ["diff", "--raw", "-z", "--no-abbrev", "--no-renames", c.base, c.head])).split("\0");
  const files: FrozenCase["files"] = {};
  for (let i = 0; i + 1 < out.length; i += 2) {
    const [, , base, head] = out[i]!.split(" ");
    const path = out[i + 1]!;
    if (languageOf(path)) files[path] = { base: base!, head: head! };
  }
  return files;
}

async function verifyCase(c: FullCase, w: Freeze): Promise<{ problems: string[]; mergedAt: string; files: FrozenCase["files"] }> {
  const none = { mergedAt: "", files: {} };
  const fix = await ghJson<Pull>([`repos/${c.repo}/pulls/${c.fix}`]);
  const fixed = fix.merged_at?.slice(0, 10);
  if (!fixed || fixed < w.start || fixed > w.end) return { ...none, problems: ["the fix was not merged in the fix window"] };
  const pr = await ghJson<Pull>([`repos/${c.repo}/pulls/${c.original_pr}`]);
  if (!pr.merged_at) return { ...none, problems: ["the original pull request was not merged"] };
  if (pr.head.sha !== c.head) return { ...none, problems: [`head is not the original pull request's final head (${pr.head.sha})`] };
  const linked = await ghJson<Pull[]>([`repos/${c.repo}/commits/${c.introduced_by}/pulls?per_page=100`]);
  const merged = linked.filter((p) => p.merged_at && p.base.repo.full_name.toLowerCase() === c.repo.toLowerCase());
  if (merged.length !== 1 || merged[0]!.number !== c.original_pr)
    return { ...none, problems: [`introduced_by belongs to ${merged.length ? merged.map((p) => `#${p.number}`).join(", ") : "no merged pull request"}, not only #${c.original_pr}`] };
  const dir = await localCopy(c.repo, [c.base, c.head, pr.base.sha]);
  if (!dir) return { ...none, problems: ["GitHub no longer has one of its commits"] };
  const problems = await caseProblems(dir, c, [...VERSION_1_RULES]);
  // The Action compares the head with the base branch, so the same commit must come out.
  if (!(await isAncestor(dir, c.base, pr.base.sha))) problems.push("base is not on the branch the original pull request was merged into");
  else if ((await git(dir, ["merge-base", pr.base.sha, c.head])).trim() !== c.base) problems.push("base is not the merge base the Action would use");
  return { problems, mergedAt: pr.merged_at, files: await fileHashes(dir, c) };
}

async function verify(w: Freeze): Promise<void> {
  const { screened, candidates } = await loadScreening();
  const problems = VERSION_1_RULES.flatMap((r) => screeningProblems(r, candidates[r] ?? [], screened[r] ?? []));
  for (const rule of VERSION_1_RULES) {
    const bots = new Set((candidates[rule] ?? []).filter((c) => c.bot).map((c) => `${c.repo}#${c.number}`));
    for (const d of screened[rule] ?? []) {
      if (bots.has(`${d.repo}#${d.number}`)) continue;
      if (!Quotes.safeParse(await readJson(quotesPath(rule, d))).success)
        problems.push(`${decisionId(rule, d)}: no quotes of the description and the code in the local cache`);
    }
  }
  const verified: Verified = {};
  for (const c of allCases(screened)) {
    const r = await verifyCase(c, w);
    problems.push(...r.problems.map((p) => `${caseId(c)}: ${p}`));
    if (!r.problems.length) verified[caseId(c)] = { hash: listHash(c), original_merged_at: r.mergedAt, files: r.files };
    console.log(`${caseId(c)}: ${r.problems.length ? "PROBLEM" : "ok"}`);
  }
  await writeJson(VERIFIED, verified);
  stop(problems);
  console.log("Screening is complete, and every case is verified.");
}

/** The screening must be complete, and every case must be exactly as it was verified. */
async function verifiedCases(): Promise<{ screened: Screened; verified: Verified }> {
  const { screened, candidates } = await loadScreening();
  const verified = (await readJson<Verified>(VERIFIED)) ?? {};
  stop([
    ...VERSION_1_RULES.flatMap((r) => screeningProblems(r, candidates[r] ?? [], screened[r] ?? [])),
    ...allCases(screened)
      .filter((c) => verified[caseId(c)]?.hash !== listHash(c))
      .map((c) => `${caseId(c)}: not verified as it is now; run verify again`),
  ]);
  return { screened, verified };
}

async function sheetAndVerdicts(): Promise<{ sheet: Sheet; verdicts: Verdict[] }> {
  const sheet = await readJson<Sheet>(SHEET);
  if (!sheet) throw new Error("no check sheet yet: run sheet first");
  const text = await readFile(VERDICTS, "utf8").catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return "";
    throw e;
  });
  return { sheet, verdicts: text.split("\n").filter(Boolean).map((l) => Verdict.parse(JSON.parse(l))) };
}

async function show(item: ToCheck, screened: Screened): Promise<void> {
  console.log(`\n${"=".repeat(90)}\n${item.id}  (${item.kind === "case" ? "accepted" : "rejected"})`);
  for (const rule of VERSION_1_RULES) {
    for (const d of screened[rule] ?? []) {
      const c = casesOf(rule, screened[rule]!).find((x) => caseId(x) === item.id && x.repo === d.repo && x.fix === d.number);
      if (item.kind === "case" ? !c : decisionId(rule, d) !== item.id) continue;
      const url = `https://github.com/${d.repo}`;
      console.log(`Fix:       ${url}/pull/${d.number}\nReason:    ${d.reason}`);
      d.evidence.forEach((e) => console.log(`Evidence:  ${e}`));
      if (c)
        console.log(
          `Original:  ${url}/pull/${c.original_pr} (introduced by ${url}/commit/${c.introduced_by})\n` +
            `Bug:       ${url}/blob/${c.head}/${encodeURI(c.file)}#L${c.line_start}-L${c.line_end} (anchor line ${c.anchor_line})\n` +
            `Before:    ${url}/blob/${c.base}/${encodeURI(c.file)}\n` +
            `Absent, then present: ${c.absent_then_present}\nScope:     ${c.scope}`,
        );
      const q = Quotes.safeParse(await readJson(quotesPath(rule, d)));
      if (q.success) console.log(`\nDevelopers wrote:\n${q.data.description}\n\nCode:\n${q.data.code}`);
    }
  }
  console.log(
    item.kind === "case"
      ? "\nCorrect means the bug, its place, the original pull request and the scope are all right."
      : "\nCorrect means it was right to reject this, for the reason given.",
  );
}

async function check(): Promise<void> {
  const { screened } = await verifiedCases();
  const skipped = new Set<string>();
  for (;;) {
    const { sheet, verdicts } = await sheetAndVerdicts();
    const { toCheck, problems } = ownerCheck(sheet, screened, verdicts);
    const next = toCheck.find((t) => !skipped.has(`${t.id}:${t.hash}`));
    if (!next) {
      console.log(`\n${toCheck.length} left to check.`);
      problems.forEach((p) => console.log(`- ${p}`));
      if (!toCheck.length && !problems.length) console.log("Everything is checked. Next: freeze.");
      return;
    }
    console.log(`\n${toCheck.length} left to check.`);
    await show(next, screened);
    const a = await askOwner("\n[c]orrect  [w]rong  [s]kip  [q]uit > ", ["c", "w", "s", "q"] as const);
    if (a === "q") return;
    if (a === "s") {
      skipped.add(`${next.id}:${next.hash}`);
      continue;
    }
    const note = await askNote();
    const v: Verdict = { id: next.id, hash: next.hash, verdict: a === "c" ? "correct" : "wrong", ...(note ? { note } : {}), checked_by: "owner", at: new Date().toISOString() };
    await appendFile(VERDICTS, JSON.stringify(v) + "\n");
  }
}

async function freeze(): Promise<void> {
  const { screened, verified } = await verifiedCases();
  const { sheet, verdicts } = await sheetAndVerdicts();
  const { toCheck, problems } = ownerCheck(sheet, screened, verdicts);
  stop([...problems, ...toCheck.map((t) => `${t.id}: the owner still has to check it`)]);
  const cases: FrozenCase[] = allCases(screened).map((c) => {
    const v = verified[caseId(c)]!;
    return { ...c, original_merged_at: v.original_merged_at, files: v.files };
  });
  await writeJson(join(OUT, "cases.json"), cases);
  const hash = listHash(cases);
  console.log(`${cases.length} cases, hash ${hash}\nCommit eval/bugfix/, then: git tag -s ${CASES_TAG} -m "Bug-fix cases frozen before the run: ${hash}"`);
}

const command = process.argv[2];
const window = await requireFreeze(ROOT);
if ((await readJson(join(OUT, "cases.json"))) && command !== "check") {
  const tagged = await git(ROOT, ["tag", "-l", CASES_TAG]);
  if (tagged.trim()) throw new Error(`${CASES_TAG} exists, so the cases can no longer change`);
}
if (command === "verify") await verify(window);
else if (command === "sheet") {
  if (await readJson(SHEET)) throw new Error("the sample is already fixed, and cannot be drawn again");
  await writeJson(SHEET, makeSheet((await verifiedCases()).screened));
  console.log("Wrote eval/bugfix/sheet.json. Commit it, then run check.");
} else if (command === "check") await check();
else if (command === "freeze") await freeze();
else throw new Error("usage: npm run bugfix:cases -- verify | sheet | check | freeze");
