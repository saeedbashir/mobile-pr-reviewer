import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  hasAppTarget, inHashOrder, isReactNativeApp, listHash, ownerSample, pickFresh, recallStatus, repoBootstrap,
  searchRange, SEARCHES, takeCases, tooManyWrong, type BugCase,
} from "../eval/bugfix.js";
import { VERSION_1_RULES } from "../src/rules.js";
import { blame, isDay, requireFreeze } from "../scripts/bugfix-git.js";
import { searchAll, type RawPage } from "../scripts/bugfix-search.js";

// Made-up repositories, pull requests and code only: no real bug fix is used here.
const bug = (i: number, over: Partial<BugCase> = {}): BugCase => ({ rule: "RN-ASYNC-RACE", repo: `made-up/app${i}`, fix: i, bug: `bug${i}`, ...over });
const many = (n: number) => Array.from({ length: n }, (_, i) => bug(i));

describe("choosing cases", () => {
  it("searches for every shipped rule, and no other", () => {
    expect(Object.keys(SEARCHES).sort()).toEqual([...VERSION_1_RULES].sort());
  });

  it("orders by hash, whatever order it is given", () => {
    const ids = ["a/b#1", "a/b#2", "c/d#3", "e/f#4"];
    const id = (x: string) => x;
    expect(inHashOrder(ids, id)).toEqual(inHashOrder([...ids].reverse(), id));
    expect([...inHashOrder(ids, id)].sort()).toEqual(ids);
  });

  it("stops at 30, with 3 per repository in any letter case, and counts one original bug once", () => {
    expect(takeCases(many(40))).toHaveLength(30);
    const same = [1, 2, 3, 4].map((i) => bug(i, { repo: i % 2 ? "Made-Up/App" : "made-up/app" }));
    expect(takeCases(same).map((c) => c.fix)).toEqual([1, 2, 3]);
    expect(takeCases([bug(1, { repo: "x/y", bug: "b" }), bug(2, { repo: "x/y", bug: "b" })]).map((c) => c.fix)).toEqual([1]);
    // The same label in another repository is a different bug.
    expect(takeCases([bug(1, { bug: "b" }), bug(2, { bug: "b" })])).toHaveLength(2);
  });

  it("samples a quarter of accepted cases with at least 10, and 10 rejected ones", () => {
    expect([4, 30, 41].map((n) => ownerSample(many(n), "accepted").length)).toEqual([4, 10, 11]);
    expect([4, 50].map((n) => ownerSample(many(n), "rejected").length)).toEqual([4, 10]);
    expect(tooManyWrong(1, 10)).toBe(false);
    expect(tooManyWrong(2, 10)).toBe(true);
    expect(tooManyWrong(1, 4)).toBe(true);
    expect(tooManyWrong(0, 0)).toBe(false);
  });

  it("takes new pull requests from each repository in turn", () => {
    const prs = [...[1, 2, 3, 4, 5].map((number) => ({ repo: "b/b", number })), { repo: "a/a", number: 9 }];
    expect(pickFresh(prs, 4).map((p) => p.repo)).toEqual(["a/a", "b/b", "b/b", "b/b"]);
    expect(pickFresh(prs, 4)).toEqual(pickFresh([...prs].reverse(), 4));
    expect(pickFresh(prs)).toHaveLength(6);
    expect(pickFresh([])).toEqual([]);
  });

  it("hashes a list the same way whatever the key order, but not the item order", () => {
    expect(listHash([{ a: 1, b: { c: 2, d: 3 } }])).toBe(listHash([{ b: { d: 3, c: 2 }, a: 1 }]));
    expect(listHash([1, 2])).not.toBe(listHash([2, 1]));
  });
});

describe("what may be published", () => {
  it("needs 20 cases from 5 repositories for a percentage", () => {
    const from = (n: number, repos: number) => Array.from({ length: n }, (_, i) => ({ repo: `r/${i % repos}` }));
    expect(recallStatus([])).toBe("not measured");
    expect(recallStatus(from(19, 10))).toBe("counts only");
    expect(recallStatus(from(20, 4))).toBe("counts only");
    expect(recallStatus(from(20, 5))).toBe("percentage");
  });

  it("resamples whole repositories, reproducibly and in any row order", () => {
    // Two repositories that disagree completely: resampling rows would give a much narrower interval.
    const rows = [...Array.from({ length: 10 }, () => ({ repo: "a/a", value: 1 })), ...Array.from({ length: 10 }, () => ({ repo: "b/b", value: 0 }))];
    const r = repoBootstrap(rows, 2000);
    expect(r).toEqual({ mean: 0.5, low: 0, high: 1 });
    expect(repoBootstrap([...rows].reverse(), 2000)).toEqual(r);
    expect(repoBootstrap([{ repo: "a/a", value: 0 }, { repo: "b/b", value: 0 }], 100)).toEqual({ mean: 0, low: 0, high: 0 });
    expect(() => repoBootstrap([])).toThrow(/no rows/);
  });
});

describe("recognising apps", () => {
  it("needs an application target, not a watch app or framework", () => {
    expect(hasAppTarget('productType = "com.apple.product-type.application";')).toBe(true);
    expect(hasAppTarget('productType = "com.apple.product-type.application.watchapp2";')).toBe(false);
    expect(hasAppTarget('productType = "com.apple.product-type.framework";')).toBe(false);
  });

  it("needs react-native as a dependency, with an app config or native folder in the same folder", () => {
    const pkg = (path: string, json: unknown) => ({ path, text: JSON.stringify(json) });
    const app = { dependencies: { "react-native": "0.1.0" } };
    expect(isReactNativeApp(["package.json", "ios/Podfile"], pkg("package.json", app))).toBe(true);
    expect(isReactNativeApp(["apps/m/app.config.ts"], pkg("apps/m/package.json", app))).toBe(true);
    expect(isReactNativeApp(["other/app.json", "iosstuff/x"], pkg("package.json", app))).toBe(false);
    expect(isReactNativeApp(["ios/Podfile"], pkg("package.json", { peerDependencies: app.dependencies }))).toBe(false);
    expect(isReactNativeApp(["ios/Podfile"], { path: "package.json", text: "not json" })).toBe(false);
    expect(isReactNativeApp(["ios/Podfile"], pkg("package.json", null))).toBe(false);
  });
});

describe("complete searches", () => {
  it("splits a range until each part is under the limit, and loses nothing", async () => {
    // 400 results on each of days 1 to 10.
    const all = await searchRange<string>(1, 10, async (lo, hi) => {
      const total = 400 * (hi - lo + 1);
      if (total >= 1000) return { total, items: [] };
      return { total, items: Array.from({ length: total }, (_, i) => `${lo + Math.floor(i / 400)}:${i % 400}`) };
    });
    expect(new Set(all).size).toBe(4000);
    expect(all).toHaveLength(4000);
    expect(await searchRange(5, 4, async () => ({ total: 1, items: [1] }))).toEqual([]);
  });

  it("stops when one day alone reaches the limit", async () => {
    await expect(searchRange(1, 4, async () => ({ total: 1000, items: [] }))).rejects.toThrow(/cannot split/);
  });

  const page = (total: number, items: number[], incomplete = false): RawPage => ({ total_count: total, incomplete_results: incomplete, items });
  const run = (answers: RawPage[]) => {
    let i = 0;
    return searchAll(async () => answers[i++]!, (x) => x as number, String);
  };

  it("reads every page, and retries incomplete or short answers", async () => {
    expect(await run([page(3, [1, 2]), page(3, [3])])).toEqual({ total: 3, items: [1, 2, 3] });
    expect((await run([page(2, [1], true), page(2, [1, 2])])).items).toEqual([1, 2]);
    expect((await run([page(2, [1]), page(2, []), page(2, [1, 2])])).items).toEqual([1, 2]);
    expect((await run([page(3, [1]), page(2, [2]), page(2, [1, 2])])).items).toEqual([1, 2]);
    expect(await run([page(1000, [1])])).toEqual({ total: 1000, items: [] });
    expect(await run([page(0, [])])).toEqual({ total: 0, items: [] });
  });

  it("stops when results stay incomplete", async () => {
    await expect(run([page(2, [1], true), page(2, [1], true), page(2, [1], true)])).rejects.toThrow(/stayed incomplete/);
  });
});

describe("git checks, in a throwaway repository", () => {
  let dir: string;
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const put = async (path: string, text: string) => {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  };
  const commit = (m: string) => {
    git("add", "-A");
    git("commit", "-q", "--no-verify", "-m", m);
    return git("rev-parse", "HEAD");
  };

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "mpr-bugfix-"));
    git("init", "-q", "-b", "main");
    git("config", "user.name", "Test");
    git("config", "user.email", "test@example.com");
    // A throwaway key: the real signing key is never used here.
    const key = join(dir, ".git", "test_key");
    execFileSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", key]);
    const pub = execFileSync("ssh-keygen", ["-y", "-f", key], { encoding: "utf8" }).trim();
    await writeFile(join(dir, ".git", "signers"), `test@example.com ${pub}\n`);
    git("config", "gpg.format", "ssh");
    git("config", "user.signingkey", `${key}.pub`);
    git("config", "gpg.ssh.allowedSignersFile", join(dir, ".git", "signers"));
    git("config", "commit.gpgsign", "false");
    git("config", "core.hooksPath", "/dev/null");
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("refuses until both freezes are signed and in order, and when anything frozen changes", async () => {
    await put("docs/bug-fix-test-protocol.md", "protocol\n");
    await put("rules/a.md", "v1\n");
    commit("protocol");
    await expect(requireFreeze(dir)).rejects.toThrow(/v2-protocol-frozen is missing/);
    git("tag", "-s", "v2-protocol-frozen", "-m", "p");
    await expect(requireFreeze(dir)).rejects.toThrow(/v2-rules-frozen is missing/);

    await put("rules/a.md", "v2\n");
    commit("rules");
    git("tag", "-a", "v2-rules-frozen", "-m", "unsigned");
    await expect(requireFreeze(dir)).rejects.toThrow(/v2-rules-frozen is missing or its signature/);
    git("tag", "-d", "v2-rules-frozen");
    git("tag", "-s", "v2-rules-frozen", "-m", "r");
    await expect(requireFreeze(dir)).rejects.toThrow(/cutoff\.json must be part/);

    git("tag", "-d", "v2-rules-frozen");
    await put("eval/bugfix/cutoff.json", JSON.stringify({ start: "2020-01-01", source: "https://example.com/models" }));
    commit("cutoff");
    git("tag", "-s", "v2-rules-frozen", "-m", "r");
    const w = await requireFreeze(dir);
    expect(w.start).toBe("2020-01-01");
    expect(isDay(w.end)).toBe(true);

    await put("rules/a.md", "edited after the freeze\n");
    await expect(requireFreeze(dir)).rejects.toThrow(/changed since v2-rules-frozen: rules\/a\.md/);
    git("checkout", "-q", "--", "rules/a.md");
    await put("rules/new.md", "added after the freeze\n");
    await expect(requireFreeze(dir)).rejects.toThrow(/rules\/new\.md/);
    await rm(join(dir, "rules/new.md"));
    await put("docs/bug-fix-test-protocol.md", "edited\n");
    commit("protocol edited, and committed");
    await expect(requireFreeze(dir)).rejects.toThrow(/changed since v2-protocol-frozen/);
  });

  it("blames the commit that wrote a line, past whitespace changes and renames", async () => {
    await put("old.ts", "const a = 1;\nconst theBugIsOnThisLine = startSomethingThatNeverStops();\nconst b = 2;\n");
    const introduced = commit("introduces the bug");
    git("mv", "old.ts", "new.ts");
    commit("rename");
    await put("new.ts", "const a = 1;\n    const theBugIsOnThisLine = startSomethingThatNeverStops();\nconst b = 3;\n");
    const head = commit("indent, and change another line");
    expect(await blame(dir, head, "new.ts", [2, 3])).toEqual([
      { line: 2, commit: introduced },
      { line: 3, commit: head },
    ]);
    await expect(blame(dir, "--output=x", "new.ts", [1])).rejects.toThrow(/not a commit hash/);
    await expect(blame(dir, head, "new.ts", [0])).rejects.toThrow(/not a line number/);
  });

  it("accepts only real dates", () => {
    expect(["2026-07-01", "2026-02-30", "2026-7-1", "x"].map(isDay)).toEqual([true, false, false, false]);
  });
});
