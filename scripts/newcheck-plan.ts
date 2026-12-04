/** Shared checks for the new-project check's commands: the plan, the candidate rules and the published lists. */
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { listHash } from "../eval/bugfix.js";
import { CANDIDATE_RULES_HASH, PLAN_CHANGE_COMMIT, PLAN_COMMIT, PLAN_PAGE_COMMIT, type Project, type WINDOW } from "../eval/newcheck.js";
import { VERSION_1_RULES } from "../src/rules.js";
import { git } from "./bugfix-repo.js";
import { assertCommitted, readJson, ROOT } from "./bugfix-store.js";

const exec = promisify(execFile);
export const OUT = join(ROOT, "eval", "newcheck");
/** Git-ignored: reviews, raw outputs and labels stay local until the results are published (section 7). */
export const RUN = join(ROOT, "results", "runs", "newcheck");

/** Refuses unless the published plan, candidate rule and shipped rules are unchanged, and this code is committed. */
export async function requirePlan(code: string[]): Promise<void> {
  const same = async (ref: string, paths: string[]) => {
    const changed = (await git(ROOT, ["diff", "--name-only", ref, "--", ...paths])).trim();
    const added = (await git(ROOT, ["ls-files", "--others", "--exclude-standard", "--", ...paths])).trim();
    if (changed || added) throw new Error(`changed since ${ref.slice(0, 12)}: ${[changed, added].filter(Boolean).join(", ")}`);
  };
  for (const c of [PLAN_COMMIT, PLAN_CHANGE_COMMIT, PLAN_PAGE_COMMIT])
    await exec("git", ["merge-base", "--is-ancestor", c, "HEAD"], { cwd: ROOT }).catch(() => {
      throw new Error(`the plan's commit ${c.slice(0, 12)} is not part of this branch`);
    });
  await same(PLAN_COMMIT, ["eval/candidate-rules"]);
  await same(PLAN_PAGE_COMMIT, ["docs/new-project-check.md"]);
  await same("v0.1.3", ["rules"]);
  await assertCommitted(code);
}

export const listFile = (group: number) => join(OUT, `list-group${group}.json`);
export const startedFile = (group: number) => join(OUT, `started-group${group}.json`);

export interface GroupList {
  plan: string;
  change: string;
  window: typeof WINDOW;
  group: number;
  projects: (Project & { stars: number; licence: string })[];
}

/** A published list: it must be committed, so reviews use exactly what was published. */
export async function publishedList(group: number): Promise<{ list: GroupList; hash: string }> {
  await assertCommitted([`eval/newcheck/list-group${group}.json`, "eval/newcheck/decisions.json"]);
  const list = await readJson<GroupList>(listFile(group));
  if (!list || list.group !== group) throw new Error(`group ${group}'s list has not been published`);
  return { list, hash: listHash(list) };
}

/** The same hash as the evaluation harness's: file name and contents, in name order. */
export async function rulesHash(dir: string): Promise<string> {
  const h = createHash("sha256");
  for (const f of VERSION_1_RULES.map((r) => `${r.toLowerCase()}.md`).sort()) h.update(f).update("\0").update(await readFile(join(dir, f))).update("\0");
  return h.digest("hex");
}

/** The candidate's rule files (section 1), in a fresh folder, checked against the published hash. */
export async function candidateRules(): Promise<string> {
  const dir = join(RUN, "rules");
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const rule of VERSION_1_RULES) {
    const name = `${rule.toLowerCase()}.md`;
    const from = rule === "SW-RETAIN-CYCLE" ? join(ROOT, "eval", "candidate-rules", name) : join(ROOT, "rules", name);
    await writeFile(join(dir, name), await readFile(from));
  }
  const hash = await rulesHash(dir);
  if (hash !== CANDIDATE_RULES_HASH) throw new Error(`the candidate rules' hash is ${hash}, not the published ${CANDIDATE_RULES_HASH}`);
  return dir;
}

/** The committed versions of the code a review runs, so nothing can change between batches unnoticed. */
export async function codeVersion(paths: string[]): Promise<string> {
  await assertCommitted(paths);
  const ids = await Promise.all(paths.map(async (p) => `${p}:${(await git(ROOT, ["rev-parse", `HEAD:${p}`])).trim()}`));
  return createHash("sha256").update(ids.join("\n")).digest("hex");
}
