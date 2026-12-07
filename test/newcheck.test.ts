import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listHash, MIN_STARS, USED_REPOS } from "../eval/bugfix.js";
import {
  batchOf, BATCHES_PER_GROUP, clearProblem, GROUPS, inProjectOrder, inPullOrder, inWindow, makeGroups, MIN_FINDINGS, MIN_FINISHED,
  needsGroup2, outcome, PER_GROUP, pickProjects, PLAN_CHANGE_COMMIT, PLAN_COMMIT, PLAN_PAGE_COMMIT, PRS_PER_PROJECT, STARS, WINDOW, type Judged, type Project,
} from "../eval/newcheck.js";
import { isExcluded, parseExclusions, readExclusions } from "../scripts/bugfix-repos.js";

// Made-up projects, pull requests and labels only.
const ROOT = join(import.meta.dirname, "..");
const pulls = (n = PRS_PER_PROJECT) => Array.from({ length: n }, (_, i) => ({ number: i + 1, base: "b", head: "h", merged_at: "2026-08-01T00:00:00Z" }));
const project = (repo: string): Project => ({ repo, pulls: pulls() });
const many = (kind: string, n: number) => Array.from({ length: n }, (_, i) => project(`${kind}${i}/app`));
const T: Judged = { label: "true" };
const P: Judged = { label: "plausible" };
const F = (cause: string): Judged => ({ label: "false", cause });

describe("the numbers match the published plan", () => {
  it("uses the plan's dates, sizes, limits and rules", async () => {
    const plan = await readFile(join(ROOT, "docs/new-project-check.md"), "utf8");
    expect([WINDOW.start, WINDOW.end]).toEqual(["2026-07-01", "2026-11-30"]);
    expect(plan).toContain("merged from 1 July 2026 to 30 November 2026");
    expect(plan).toContain(`**${STARS.min} to ${STARS.max} stars**`);
    expect(plan).toContain(`at least ${PRS_PER_PROJECT} eligible pull requests`);
    expect(plan).toContain(`The first ${GROUPS * PER_GROUP.swift} Swift and first ${GROUPS * PER_GROUP.typescript} React Native projects`);
    expect(plan).toContain(`each with ${PER_GROUP.swift} Swift and ${PER_GROUP.typescript} React Native projects`);
    expect(plan).toContain(`**Batches of ${(PRS_PER_PROJECT / BATCHES_PER_GROUP) * (PER_GROUP.swift + PER_GROUP.typescript)}:**`);
    expect(plan).toContain(`At least ${MIN_FINISHED * 100}% of the planned reviews finished, there are at least ${MIN_FINDINGS} distinct findings`);
    expect(STARS.max).toBeLessThan(MIN_STARS);
  });

  it("uses the candidate rules whose hash the plan gives", async () => {
    const h = createHash("sha256");
    for (const name of ["iap-txn-lifecycle.md", "rn-async-race.md", "rn-effect-cleanup.md", "sw-retain-cycle.md"]) {
      const dir = name === "sw-retain-cycle.md" ? "eval/candidate-rules" : "rules";
      h.update(name).update("\0").update(await readFile(join(ROOT, dir, name))).update("\0");
    }
    expect(await readFile(join(ROOT, "docs/new-project-check.md"), "utf8")).toContain(h.digest("hex"));
    expect(PLAN_COMMIT).toMatch(/^[0-9a-f]{40}$/);
    expect(PLAN_CHANGE_COMMIT).toMatch(/^[0-9a-f]{40}$/);
    expect(PLAN_PAGE_COMMIT).toMatch(/^[0-9a-f]{40}$/);
    const plan = await readFile(join(ROOT, "docs/new-project-check.md"), "utf8");
    expect(plan).toContain("## Change on 2 December 2026");
    expect(plan).toContain("projects are now found one group at a time");
  });

  it("lists each published group's projects and list hash on the plan page, including the stopped run's", async () => {
    const plan = await readFile(join(ROOT, "docs/new-project-check.md"), "utf8");
    const files = ["eval/newcheck/stopped-1/list-group1.json", "eval/newcheck/list-group1.json", "eval/newcheck/list-group2.json"];
    let found = 0;
    for (const f of files) {
      const text = await readFile(join(ROOT, f), "utf8").catch(() => null);
      if (!text) continue;
      found++;
      const list = JSON.parse(text);
      expect(plan).toContain(listHash(list));
      expect(plan).toContain(f.replace("eval/newcheck/", ""));
      for (const p of list.projects) expect(plan).toContain(`[${p.repo}](https://github.com/${p.repo})`);
    }
    expect(found).toBeGreaterThan(0);
  });
});

describe("choosing projects", () => {
  it("orders by hash whatever the input order or letter case", () => {
    const xs = many("x", 12);
    expect(inProjectOrder([...xs].reverse())).toEqual(inProjectOrder(xs));
    expect(inProjectOrder(xs.map((x) => ({ ...x, repo: x.repo.toUpperCase() }))).map((x) => x.repo.toLowerCase())).toEqual(inProjectOrder(xs).map((x) => x.repo));
    expect(inPullOrder("A/B", pulls())).toEqual(inPullOrder("a/b", [...pulls()].reverse()));
  });

  it("takes the first that qualify, one per owner across both languages, and stops checking when it has enough", async () => {
    const xs = [...many("x", 8), project("x0/second"), project("X1/third")];
    const order = inProjectOrder(xs).map((x) => x.repo);
    const rejected = order[0]!;
    const checked: string[] = [];
    const owners = new Set<string>();
    const got = await pickProjects(xs, 3, owners, async (c) => {
      checked.push(c.repo);
      return c.repo === rejected ? null : c;
    });
    const expected: string[] = [];
    const seen = new Set<string>();
    for (const r of order.slice(1)) {
      const o = r.toLowerCase().split("/")[0]!;
      if (expected.length < 3 && !seen.has(o)) {
        seen.add(o);
        expected.push(r);
      }
    }
    expect(got.map((p) => p.repo)).toEqual(expected);
    expect(checked.length).toBeLessThan(xs.length);
    const sameOwner = `${expected[0]!.split("/")[0]!.toUpperCase()}/other-language`;
    expect(await pickProjects([project(sameOwner)], 1, owners, async (c) => c)).toEqual([]);
  });

  it("refuses a project without exactly 20 pull requests", async () => {
    await expect(pickProjects([{ repo: "a/b" }], 1, new Set(), async () => ({ repo: "a/b", pulls: pulls(19) }))).rejects.toThrow(/19 pull requests/);
  });

  it("makes two groups of 3 Swift and 2 React Native, and none when projects are missing", () => {
    const [s, t] = [many("s", 6), many("t", 4)];
    expect(makeGroups(s, t)!.map((g) => g.map((p) => p.repo))).toEqual([
      ["s0/app", "s1/app", "s2/app", "t0/app", "t1/app"],
      ["s3/app", "s4/app", "s5/app", "t2/app", "t3/app"],
    ]);
    expect(makeGroups(s.slice(0, 3), t.slice(0, 2), 1)).toEqual([makeGroups(s, t)![0]]);
    expect(makeGroups(s.slice(0, 2), t.slice(0, 2), 1)).toBeNull();
    expect(makeGroups(s, t, 1)).toBeNull();
    expect(() => makeGroups(s, t, 3)).toThrow(/not a group number/);
    expect(makeGroups(s.slice(1), t)).toBeNull();
    expect(makeGroups(s, t.slice(1))).toBeNull();
  });

  it("splits a group into five batches of 20 that cover every pull request once", () => {
    const group = makeGroups(many("s", 6), many("t", 4))![0]!;
    const all = [1, 2, 3, 4, 5].map((b) => batchOf(group, b));
    expect(all.map((b) => b.length)).toEqual([20, 20, 20, 20, 20]);
    for (const b of all) for (const p of group) expect(b.filter((x) => x.repo === p.repo)).toHaveLength(4);
    expect(new Set(all.flat().map((x) => `${x.repo}#${x.pull.number}`)).size).toBe(100);
    for (const bad of [0, 6, 1.5]) expect(() => batchOf(group, bad)).toThrow(/not a batch number/);
  });

  it("keeps only the window's days, in UTC", () => {
    const days = ["2026-06-30T23:59:59Z", "2026-07-01T00:00:00Z", "2026-11-30T23:59:59Z", "2026-12-01T00:00:00Z", "2026-12-01T01:00:00+05:00", ""];
    expect(days.map(inWindow)).toEqual([false, true, true, false, true, false]);
  });
});

describe("leaving projects out", () => {
  it("leaves out owners, repositories, everything used so far and the owner's own, in any letter case", () => {
    const x = parseExclusions("# a comment\nSomeOwner\nother/Repo\n\n");
    expect(["someowner/app", "SOMEOWNER/x", "Other/repo", "SaeedBashir/x", ...USED_REPOS].every((r) => isExcluded(x, r))).toBe(true);
    expect(["other/second", "someowner2/app"].some((r) => isExcluded(x, r))).toBe(false);
  });

  it("needs an exclusion file, and refuses one inside the repository", async () => {
    await expect(readExclusions(undefined)).rejects.toThrow(/required/);
    await expect(readExclusions(join(ROOT, "package.json"))).rejects.toThrow(/outside this repository/);
    const dir = await mkdtemp(join(tmpdir(), "mpr-exclude-"));
    try {
      await writeFile(join(dir, "list.txt"), "made-up-owner\n");
      expect(isExcluded(await readExclusions(join(dir, "list.txt")), "Made-Up-Owner/app")).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("does nothing without the projects command and a group", () => {
    const run = (...args: string[]) => () => execFileSync("npx", ["tsx", "scripts/newcheck.ts", ...args], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    expect(run()).toThrow(/usage/);
    expect(run("projects")).toThrow(/--group must be a whole number of at least 1/);
    // Starts the script twice, which is slow when every test file runs at once.
  }, 30_000);
});

describe("reading the result", () => {
  it("stops for two false findings with one cause, whatever the spacing or case, or three more false than true", () => {
    expect(clearProblem([])).toBeNull();
    expect(clearProblem([F("a"), F("b"), P])).toBeNull();
    expect(clearProblem([T, T, T, T, T, F("Same cause"), F(" same cause ")])).toMatch(/same cause/);
    expect(clearProblem([F("a"), F("b"), F("c")])).toMatch(/3 more/);
    expect(clearProblem([T, F("a"), F("b"), F("c")])).toBeNull();
    expect(() => clearProblem([{ label: "false" }])).toThrow(/no cause/);
  });

  it("runs group 2 only for too few findings, never because of how good they are", () => {
    const four = [T, T, T, T];
    expect(needsGroup2(four, true)).toBe(true);
    expect(needsGroup2([P, P, P, P], true)).toBe(true);
    expect(needsGroup2([], true)).toBe(true);
    expect(needsGroup2([...four, T], true)).toBe(false);
    expect(needsGroup2([P, P, P, P, P], true)).toBe(false);
    expect(needsGroup2(four, false)).toBe(false);
    expect(needsGroup2([F("a"), F("a")], true)).toBe(false);
  });

  it("meets the bar only with 95% finished, 5 findings, and more true than the rest together", () => {
    expect(outcome([T, T, T, P, F("a")], 100, 95)).toBe("meets the bar");
    expect(outcome([T, T, T, P, F("a")], 100, 94)).toBe("unclear");
    expect(outcome([T, T, T, T], 100, 100)).toBe("unclear");
    expect(outcome([T, T, T, P, P, F("a")], 100, 100)).toBe("unclear");
    expect(outcome([T, T, T, T, P, P, F("a")], 200, 190)).toBe("meets the bar");
    expect(outcome([], 100, 100)).toBe("unclear");
    expect(outcome([], 0, 0)).toBe("unclear");
    expect(outcome([T, T, T, T, T, T, F("x"), F("x")], 100, 100)).toBe("clear problem");
  });
});
