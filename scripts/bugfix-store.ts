/** Files, local git copies and prompts shared by the bug-fix test commands. */
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { listHash } from "../eval/bugfix.js";
import { Decision, type Candidate, type FullCase } from "../eval/bugfix-records.js";
import { VERSION_1_RULES } from "../src/rules.js";
import type { RuleId } from "../src/schema.js";
import { assertSha } from "./args.js";
import { RULES_TAG } from "./bugfix-git.js";
import { git } from "./bugfix-repo.js";
import type { RawPage } from "./bugfix-search.js";
import { assertPublicRepo, gh } from "./github.js";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const OUT = join(ROOT, "eval", "bugfix");
export const CACHE = join(ROOT, "eval", "realworld", "cache", "bugfix");
export const CASES_TAG = "v2-cases-frozen";
export const FRESH_TAG = "v2-fresh-prs-frozen";

export async function readJson<T>(path: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as T;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new Error(`${path}: ${(e as Error).message}`, { cause: e });
  }
}

export async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.tmp`, JSON.stringify(value, null, 2) + "\n");
  await rename(`${path}.tmp`, path);
}

/** GitHub allows 30 searches a minute. */
export async function searchRequest(kind: "repositories" | "issues", q: string, page: number, perPage = 100): Promise<RawPage> {
  await new Promise((r) => setTimeout(r, 2100));
  return JSON.parse(await gh(["-X", "GET", `search/${kind}`, "-f", `q=${q}`, "-F", `per_page=${perPage}`, "-F", `page=${page}`])) as RawPage;
}

/** Each file must be committed exactly as it is now. */
export async function assertCommitted(paths: string[]): Promise<void> {
  for (const p of paths) {
    const tracked = (await git(ROOT, ["ls-files", "--", p])).trim();
    const dirty = (await git(ROOT, ["status", "--porcelain", "--", p])).trim();
    if (!tracked || dirty) throw new Error(`${p} must be committed, with no changes, before this step`);
  }
}

export type Screened = Partial<Record<RuleId, Decision[]>>;

export async function loadScreening(): Promise<{ screened: Screened; candidates: Record<string, Candidate[]> }> {
  const found = await readJson<{ rules: Record<string, Candidate[]> }>(join(OUT, "candidates.json"));
  if (!found) throw new Error("eval/bugfix/candidates.json is missing: run the search first");
  const raw = await readJson<Record<string, unknown>>(join(OUT, "screening.json"));
  if (!raw) throw new Error("eval/bugfix/screening.json is missing");
  const unknown = Object.keys(raw).filter((r) => !(VERSION_1_RULES as string[]).includes(r));
  if (unknown.length) throw new Error(`screening.json: unknown rule ${unknown.join(", ")}`);
  const screened: Screened = {};
  for (const rule of VERSION_1_RULES) screened[rule] = z.array(Decision).parse(raw[rule] ?? []);
  return { screened, candidates: found.rules };
}

/** The quotes behind a decision. They hold other people's code, so they stay in the git-ignored cache. */
export const quotesPath = (rule: RuleId, d: { repo: string; number: number }) =>
  join(CACHE, "quotes", rule, `${d.repo.replace("/", "__")}-${d.number}.json`);
export const Quotes = z.strictObject({ description: z.string().min(1), code: z.string().min(1) });

export interface FrozenCase extends FullCase {
  original_merged_at: string;
  /** Git's hash of each changed source file, before and after. */
  files: Record<string, { base: string; head: string }>;
}

/** A frozen list, only if it is exactly what its signed tag published. */
async function frozenList<T>(name: string, tag: string): Promise<{ list: T[]; hash: string }> {
  const list = await readJson<T[]>(join(OUT, name));
  if (!list) throw new Error(`eval/bugfix/${name} is missing`);
  const hash = listHash(list);
  try {
    await git(ROOT, ["tag", "-v", tag]);
    await git(ROOT, ["merge-base", "--is-ancestor", `refs/tags/${RULES_TAG}^{commit}`, `refs/tags/${tag}^{commit}`]);
  } catch {
    throw new Error(`${tag} is missing, its signature does not verify, or it does not come after ${RULES_TAG}`);
  }
  const message = await git(ROOT, ["for-each-ref", "--format=%(contents)", `refs/tags/${tag}`]);
  const tagged = JSON.parse(await git(ROOT, ["show", `refs/tags/${tag}:eval/bugfix/${name}`])) as unknown;
  if (listHash(tagged) !== hash || !message.includes(hash)) throw new Error(`${name} does not match the hash published in ${tag}`);
  return { list, hash };
}

export async function frozenCases(): Promise<{ cases: FrozenCase[]; hash: string }> {
  const { list, hash } = await frozenList<FrozenCase>("cases.json", CASES_TAG);
  return { cases: list, hash };
}

/** A new pull request in the false-alarm test. */
export interface FreshPr {
  repo: string;
  number: number;
  base: string;
  head: string;
  merged_at: string;
}
export const frozenFresh = () => frozenList<FreshPr>("fresh-prs.json", FRESH_TAG);

const hasCommit = (dir: string, sha: string) =>
  git(dir, ["cat-file", "-e", `${sha}^{commit}`]).then(
    () => true,
    () => false,
  );

/** True only if GitHub answers that the commit is not there. A network error is thrown, never taken as gone. */
async function isGone(repo: string, sha: string): Promise<boolean> {
  try {
    await gh([`repos/${repo}/commits/${sha}`, "--jq", ".sha"]);
    return false;
  } catch (e) {
    if (/HTTP (404|422|451)/.test(String((e as Error).message))) return true;
    throw e;
  }
}

/**
 * A local copy that holds these commits, or null if GitHub no longer has one.
 * Nothing is checked out, so no code, hook or filter from the repository runs.
 */
export async function localCopy(repo: string, shas: string[]): Promise<string | null> {
  shas.forEach(assertSha);
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`not a repository name: ${repo}`);
  const dir = join(CACHE, "repos", repo.replace("/", "__"));
  // Lets git show that it needs a login, instead of waiting for one.
  process.env.GIT_TERMINAL_PROMPT = "0";
  const missing: string[] = [];
  for (const sha of shas) if (!existsSync(dir) || !(await hasCommit(dir, sha))) missing.push(sha);
  if (!missing.length) return dir;
  for (const sha of missing) if (await isGone(repo, sha)) return null;
  await assertPublicRepo(repo);
  if (!existsSync(dir)) {
    await mkdir(dirname(dir), { recursive: true });
    // Cloned under another name first, so an interrupted clone is never used.
    await rm(`${dir}.partial`, { recursive: true, force: true });
    await git(ROOT, ["clone", "-q", "--filter=blob:none", "--no-checkout", `https://github.com/${repo}.git`, `${dir}.partial`]);
    await rename(`${dir}.partial`, dir);
  }
  for (const sha of missing) if (!(await hasCommit(dir, sha))) await git(dir, ["fetch", "-q", "--filter=blob:none", "origin", sha]);
  return dir;
}

/** Asks in the owner's own terminal, so the answers are the owner's. */
export async function askOwner<T extends string>(question: string, answers: readonly T[]): Promise<T> {
  if (!process.stdin.isTTY) throw new Error("run this in your own terminal: the answers must be yours");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (;;) {
      const a = (await rl.question(question)).trim().toLowerCase();
      if ((answers as readonly string[]).includes(a)) return a as T;
    }
  } finally {
    rl.close();
  }
}

export async function askNote(): Promise<string | undefined> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question("Note (optional, no source code: it is published) > ")).trim() || undefined;
  } finally {
    rl.close();
  }
}
