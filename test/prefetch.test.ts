import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { selectAt } from "../scripts/bugfix-repo.js";
import { blobsToRead, missingBlobs, prefetch, withRetries } from "../scripts/prefetch.js";
import { VERSION_1_RULES } from "../src/rules.js";

// A made-up repository, copied from disk without its file contents, as the search copies from GitHub.
const rules = [...VERSION_1_RULES];
const BODY = Array.from({ length: 30 }, (_, i) => `let line${i} = ${i}`).join("\n");
let root = "";
let origin = "";
let base = "";
let head = "";
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const commit = () => {
  git(origin, "add", "-A");
  git(origin, "-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", "commit", "-q", "--no-verify", "-m", "x");
  return git(origin, "rev-parse", "HEAD");
};
const partialCopy = (name: string) => {
  const dir = join(root, name);
  git(root, "clone", "-q", "--filter=blob:none", "--no-checkout", pathToFileURL(origin).href, dir);
  return dir;
};

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "mpr-prefetch-"));
  origin = join(root, "origin");
  await mkdir(join(origin, "App"), { recursive: true });
  git(origin, "init", "-q", "-b", "main");
  git(origin, "config", "uploadpack.allowFilter", "true");
  git(origin, "config", "uploadpack.allowAnySHA1InWant", "true");
  await writeFile(join(origin, "App/Changed.swift"), "let a = 1\n");
  await writeFile(join(origin, "App/Old name.swift"), BODY);
  await writeFile(join(origin, "App/Deleted.swift"), "let gone = 1\n");
  await writeFile(join(origin, "README.md"), "one\n");
  base = commit();
  await writeFile(join(origin, "App/Changed.swift"), "let a = 2\n");
  await rename(join(origin, "App/Old name.swift"), join(origin, "App/é [new].swift"));
  await writeFile(join(origin, "App/é [new].swift"), `${BODY}\nlet more = 1\n`);
  await rm(join(origin, "App/Deleted.swift"));
  await writeFile(join(origin, "App/Added.tsx"), "export const a = 1;\n");
  await writeFile(join(origin, "App/AddedTests.swift"), "let t = 1\n");
  await writeFile(join(origin, "README.md"), "two\n");
  head = commit();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

describe("downloading a pull request's files together", () => {
  it("lists both sides of each changed file a rule covers, and nothing else", async () => {
    const id = (rev: string, path: string) => git(origin, "rev-parse", `${rev}:${path}`);
    expect((await blobsToRead(origin, base, head, rules)).sort()).toEqual(
      [
        id(base, "App/Changed.swift"), id(head, "App/Changed.swift"), id(base, "App/Old name.swift"), id(head, "App/é [new].swift"),
        id(head, "App/Added.tsx"), id(head, "App/AddedTests.swift"),
      ].sort(),
    );
  });

  it("leaves selectAt nothing to download, and the same result as a full copy", async () => {
    const dir = partialCopy("copy");
    const ids = await blobsToRead(origin, base, head, rules);
    expect((await missingBlobs(dir, ids)).sort()).toEqual([...ids].sort());
    await prefetch(dir, base, head, rules);
    expect(await missingBlobs(dir, ids)).toEqual([]);

    const pick = (s: Awaited<ReturnType<typeof selectAt>>) => ({ ...s, files: s.files.map(({ parsed: _, ...f }) => f) });
    const full = pick(await selectAt(origin, base, head, rules, 40));
    expect(full.files.map((f) => f.path).sort()).toEqual(["App/Added.tsx", "App/Changed.swift", "App/é [new].swift"]);
    vi.stubEnv("GIT_NO_LAZY_FETCH", "1");
    expect(pick(await selectAt(dir, base, head, rules, 40))).toEqual(full);
    vi.unstubAllEnvs();
  });

  it("stops when the files cannot be downloaded", async () => {
    const dir = partialCopy("offline");
    git(dir, "remote", "set-url", "origin", pathToFileURL(join(root, "nowhere")).href);
    await expect(prefetch(dir, base, head, rules)).rejects.toThrow();
  });
});

describe("trying a download again", () => {
  const run = async (failures: number) => {
    const slept: number[] = [];
    let calls = 0;
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const work = async () => {
      if (++calls <= failures) throw new Error(`failure ${calls}`);
      return "done";
    };
    const result = await withRetries(work, [1, 2, 3], async (ms) => void slept.push(ms)).catch((e: Error) => e.message);
    log.mockRestore();
    return { result, calls, slept };
  };

  it("waits between tries, then gives up with the last error", async () => {
    expect(await run(0)).toEqual({ result: "done", calls: 1, slept: [] });
    expect(await run(2)).toEqual({ result: "done", calls: 3, slept: [1, 2] });
    expect(await run(9)).toEqual({ result: "failure 4", calls: 4, slept: [1, 2, 3] });
  });
});
