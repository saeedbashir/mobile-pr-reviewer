import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inAppFolder } from "../eval/newcheck.js";
import { appFolders } from "../scripts/app-folders.js";

// A made-up project with a website, a React Native app and things that only look like apps.
let root = "";
let origin = "";
let head = "";
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const rn = JSON.stringify({ dependencies: { "react-native": "0.80.0" } });
const files: Record<string, string> = {
  "package.json": JSON.stringify({ dependencies: { react: "19.0.0" } }),
  "apps/web/package.json": JSON.stringify({ dependencies: { next: "16.0.0" } }),
  "apps/web/src/page.tsx": "export const a = 1;\n",
  "apps/mobile/package.json": rn,
  "apps/mobile/app.json": "{}\n",
  "apps/mobile/src/Home.tsx": "export const b = 1;\n",
  "apps/mobile-lib/package.json": rn,
  "apps/mobile-lib/src/index.ts": "export const c = 1;\n",
  "native/package.json": rn,
  "native/ios/Podfile": "\n",
  "node_modules/x/package.json": rn,
  "node_modules/x/app.json": "{}\n",
};

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "mpr-appfolders-"));
  origin = join(root, "origin");
  for (const [p, text] of Object.entries(files)) {
    await mkdir(dirname(join(origin, p)), { recursive: true });
    await writeFile(join(origin, p), text);
  }
  git(origin, "init", "-q", "-b", "main");
  git(origin, "config", "uploadpack.allowFilter", "true");
  git(origin, "config", "uploadpack.allowAnySHA1InWant", "true");
  git(origin, "add", "-A", "--force");
  git(origin, "-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", "commit", "-q", "--no-verify", "-m", "x");
  head = git(origin, "rev-parse", "HEAD");
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe("React Native app folders", () => {
  it("finds every app folder, downloading the package.json files it needs, and nothing else", async () => {
    const dir = join(root, "copy");
    git(root, "clone", "-q", "--filter=blob:none", "--no-checkout", pathToFileURL(origin).href, dir);
    expect(await appFolders(dir, head)).toEqual(["apps/mobile/", "native/"]);
  });

  it("counts a file only when it is inside an app folder", () => {
    const folders = ["apps/mobile/", "native/"];
    expect(inAppFolder("apps/mobile/src/Home.tsx", folders)).toBe(true);
    expect(inAppFolder("apps/mobile-lib/src/index.ts", folders)).toBe(false);
    expect(inAppFolder("apps/web/src/page.tsx", folders)).toBe(false);
    expect(inAppFolder("src/App.tsx", [""])).toBe(true);
    expect(inAppFolder("src/App.tsx", [])).toBe(false);
  });
});
