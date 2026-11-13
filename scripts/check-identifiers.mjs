#!/usr/bin/env node
/**
 * Blocks client and employer identifiers from entering the repository (plan
 * section 6). The list lives outside the repository, because committing it
 * would publish it: one identifier per line, "#" starts a comment, matched
 * case-insensitively.
 *
 *   ~/.config/mpr/blocked-identifiers.txt   (or the path in MPR_BLOCKLIST)
 *
 * Modes:
 *   (default)          check the staged changes; used by the pre-commit hook
 *   --message <file>   check a commit message; used by the commit-msg hook
 *   --history          check every commit, its full message, and every tag
 *                      message on every branch; run before going public
 *
 * It fails closed: with the hook installed and no list, commits are refused.
 * Install with: npm run hooks:install
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const listPath = process.env.MPR_BLOCKLIST || join(homedir(), ".config", "mpr", "blocked-identifiers.txt");
let identifiers;
try {
  identifiers = readFileSync(listPath, "utf8")
    .split("\n")
    .map((l) => l.replace(/#.*/, "").trim())
    .filter(Boolean);
} catch {
  console.error(`check-identifiers: no list at ${listPath}. Create it (one identifier per line) before committing.`);
  process.exit(1);
}
if (identifiers.length === 0) {
  console.error(`check-identifiers: ${listPath} is empty. Add the client and employer names to block.`);
  process.exit(1);
}

const git = (args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const msgAt = process.argv.indexOf("--message");
let text;
if (process.argv.includes("--history")) {
  text = git(["log", "--all", "-p", "-m", "--format=%H %an %ae%n%B"]);
  const tags = git(["tag", "-l"]).split("\n").filter(Boolean);
  for (const t of tags) text += "\n" + git(["tag", "-l", "--format=%(contents)", t]);
} else if (msgAt !== -1) {
  text = readFileSync(process.argv[msgAt + 1], "utf8");
} else {
  text = git(["diff", "--cached", "-U0"]);
}
const lower = text.toLowerCase();
const hits = identifiers.filter((id) => lower.includes(id.toLowerCase()));
if (hits.length) {
  // Report how many matched, not which, so the output itself leaks nothing if shared.
  const where = process.argv.includes("--history") ? "the history" : msgAt !== -1 ? "the commit message" : "the staged changes";
  console.error(`check-identifiers: ${hits.length} blocked identifier(s) found in ${where}. Remove them before committing.`);
  process.exit(1);
}
console.error(`check-identifiers: clean (${identifiers.length} identifiers checked).`);
