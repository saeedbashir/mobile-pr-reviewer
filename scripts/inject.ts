/**
 * Plan section 7, tier B2: recall on real code. Takes real Swift files from a
 * local repository (read-only: git ls-tree and git show) and writes cases where a pull
 * request adds a retain cycle to one of them. The cases go to --out, which must
 * be outside this repository; the source repository is never written to.
 *
 * Three injection shapes, one per case, chosen in turn:
 *   handler   a stored closure property assigned a closure that uses self
 *   observer  a NotificationCenter block observer that uses self, token kept
 *   timer     a repeating block Timer that uses self, stored in a property
 *
 * Usage: npx tsx scripts/inject.ts --repo ../app --out ../private/injected --count 12 [--rev HEAD] [--shape rn-interval]
 */
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ParsedFile } from "../src/parse.js";
import { CANARY, CANARY_TAG } from "../eval/cases.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (n: string, d?: string) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : d);
const repo = resolve(arg("repo")!);
const out = resolve(arg("out")!);
if (!relative(ROOT, out).startsWith("..")) throw new Error("--out must be outside this repository");
const rev = arg("rev", "HEAD")!;
const count = Number(arg("count", "12"));
const git = (args: string[]) => execFileSync("git", ["-C", repo, "--no-optional-locks", ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

if (arg("shape") === "rn-interval") {
  await injectRnInterval();
  process.exit(0);
}

/**
 * React Native shape: a repeating setInterval with no cleanup, inserted as the
 * first statement of an existing useEffect callback in a real component.
 */
async function injectRnInterval() {
  const files = git(["ls-tree", "-r", "--name-only", rev]).split("\n").filter((p) => /\.(tsx|ts)$/.test(p) && !/(test|spec|stories|mock|__)/i.test(p));
  let n = 0;
  for (const path of files.sort((a, b) => (hash(a) > hash(b) ? 1 : -1))) {
    if (n >= count) break;
    const src = git(["show", `${rev}:${path}`]);
    if (src.length > 40_000) continue;
    const lines = src.split("\n");
    const at = lines.findIndex((l) => /^\s*useEffect\(\(\) => \{\s*$/.test(l));
    if (at < 0) continue;
    const indent = (lines[at]!.match(/^\s*/)?.[0] ?? "") + "  ";
    const head = [...lines.slice(0, at + 1), `${indent}setInterval(() => {}, 60000);`, ...lines.slice(at + 1)];
    const anchor = at + 2;
    const name = `inj-rn-${String(n + 1).padStart(2, "0")}`;
    const dir = join(out, "rn-effect-cleanup", "dev", name);
    const tail = `// ${CANARY_TAG}\n`;
    await mkdir(join(dir, "base", dirname(path)), { recursive: true });
    await mkdir(join(dir, "head", dirname(path)), { recursive: true });
    await writeFile(join(dir, "base", path), (src.endsWith("\n") ? src : src + "\n") + tail);
    await writeFile(join(dir, "head", path), head.join("\n") + (head.at(-1) === "" ? "" : "\n") + tail);
    const meta = {
      canary: CANARY,
      kind: "positive",
      rule: "RN-EFFECT-CLEANUP",
      composite: false,
      covers: "injected interval in real code",
      author: "ai-assisted",
      expected: [{ rule: "RN-EFFECT-CLEANUP", file: path, anchor_line: anchor, line_start: anchor, line_end: anchor }],
      lookalikes: [],
    };
    await writeFile(join(dir, "expected.json"), JSON.stringify(meta, null, 2) + "\n");
    n++;
    console.error(`${name}: ${path}`);
  }
  console.log(`${n} cases written to ${out}`);
}

// Candidate files: classes (not structs), modest size, with methods that take no arguments.
const paths = git(["ls-tree", "-r", "--name-only", rev])
  .split("\n")
  .filter((p) => p.endsWith(".swift") && !/(Tests?|Mock|Pods|Generated)/i.test(p));

let made = 0;
const shapes = ["handler", "observer", "timer"] as const;
for (const path of paths.sort((a, b) => (hash(a) > hash(b) ? 1 : -1))) {
  if (made >= count) break;
  const src = git(["show", `${rev}:${path}`]);
  if (src.length > 40_000 || !/^\s*(final\s+)?class\s+\w+/m.test(src)) continue;
  const lines = src.split("\n");
  const classLine = lines.findIndex((l) => /^(\s*)(public\s+|internal\s+|private\s+)?(final\s+)?class\s+\w+[^{]*\{\s*$/.test(l));
  if (classLine < 0) continue;
  const indent = (lines[classLine]!.match(/^\s*/)?.[0] ?? "") + "    ";
  // A method with no parameters and a body that opens on its own line, inside the class.
  const parsed = await ParsedFile.parse(src, "swift");
  let method = -1;
  let methodName = "";
  for (let i = classLine + 1; i < lines.length; i++) {
    const m = lines[i]!.match(/^(\s*)(override\s+)?(private\s+|fileprivate\s+|internal\s+|public\s+)?func\s+(\w+)\(\)\s*\{\s*$/);
    if (m && parsed.constructAt(i + 1).kind === "function_declaration") {
      method = i;
      methodName = m[4]!;
      break;
    }
  }
  if (method < 0 || methodName === "deinit") continue;
  const bodyIndent = (lines[method]!.match(/^\s*/)?.[0] ?? "") + "    ";
  const shape = shapes[made % shapes.length]!;
  const prop =
    shape === "handler" ? `${indent}private var mprHandler: (() -> Void)?` : shape === "observer" ? `${indent}private var mprToken: NSObjectProtocol?` : `${indent}private var mprTimer: Timer?`;
  const body =
    shape === "handler"
      ? [`${bodyIndent}mprHandler = {`, `${bodyIndent}    self.${methodName}()`, `${bodyIndent}}`]
      : shape === "observer"
        ? [
            `${bodyIndent}mprToken = NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in`,
            `${bodyIndent}    self.${methodName}()`,
            `${bodyIndent}}`,
          ]
        : [`${bodyIndent}mprTimer = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { _ in`, `${bodyIndent}    self.${methodName}()`, `${bodyIndent}}`];
  // The bug goes at the end of the method body, so the method does not call itself on entry.
  const close = parsed.constructAt(method + 1).endLine - 1;
  if (close <= method) continue;
  const head = [...lines.slice(0, classLine + 1), prop, ...lines.slice(classLine + 1, close), ...body, ...lines.slice(close)];
  const anchor = close + 2; // one line for the property, then the first body line, 1-based
  const name = `inj-${String(made + 1).padStart(2, "0")}-${shape}`;
  const dir = join(out, "sw-retain-cycle", "dev", name);
  const base = src.endsWith("\n") ? src : src + "\n";
  const tail = `// ${CANARY_TAG}\n`;
  await mkdir(join(dir, "base", dirname(path)), { recursive: true });
  await mkdir(join(dir, "head", dirname(path)), { recursive: true });
  await writeFile(join(dir, "base", path), base + tail);
  await writeFile(join(dir, "head", path), head.join("\n") + (head.at(-1) === "" ? "" : "\n") + tail);
  await writeFile(
    join(dir, "expected.json"),
    JSON.stringify(
      {
        canary: CANARY,
        kind: "positive",
        rule: "SW-RETAIN-CYCLE",
        composite: false,
        covers: `injected ${shape} in real code`,
        author: "ai-assisted",
        expected: [{ rule: "SW-RETAIN-CYCLE", file: path, anchor_line: anchor, line_start: anchor, line_end: anchor + 2 }],
        lookalikes: [],
      },
      null,
      2,
    ) + "\n",
  );
  made++;
  console.error(`${name}: ${path} (${methodName})`);
}
console.log(`${made} cases written to ${out}`);

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0).toString(16).padStart(8, "0");
}
