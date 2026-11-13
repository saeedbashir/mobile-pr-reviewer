// Builds the Action bundle (plan section 5: the Action ships its own code, so
// only the pinned Claude Code CLI is installed at run time).
//
//   dist/action.mjs     the Action, bundled with its dependencies
//   dist/wasm/          the parser runtime and the Swift and TSX grammars
//   dist/package.json   one dependency: the pinned CLI (with dist/package-lock.json)
//
// Usage: node scripts/build-action.mjs [--out dist]
import { build } from "esbuild";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(ROOT, process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : "dist");
const require = createRequire(import.meta.url);

await mkdir(join(out, "wasm"), { recursive: true });
await build({
  entryPoints: [join(ROOT, "src", "action-main.ts")],
  outfile: join(out, "action.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  legalComments: "none",
  // web-tree-sitter is CommonJS (Emscripten): it calls require for Node
  // built-ins and reads __dirname, neither of which an ES module defines.
  banner: {
    js: [
      "import { createRequire as __mprCreateRequire } from 'node:module';",
      "import { fileURLToPath as __mprFileURLToPath } from 'node:url';",
      "import { dirname as __mprDirname } from 'node:path';",
      "const require = __mprCreateRequire(import.meta.url);",
      "const __filename = __mprFileURLToPath(import.meta.url);",
      "const __dirname = __mprDirname(__filename);",
    ].join(" "),
  },
  logLevel: "warning",
});
await copyFile(join(dirname(require.resolve("web-tree-sitter/package.json")), "tree-sitter.wasm"), join(out, "wasm", "tree-sitter.wasm"));
for (const g of ["tree-sitter-swift.wasm", "tree-sitter-tsx.wasm"]) {
  await copyFile(join(dirname(require.resolve("tree-sitter-wasms/package.json")), "out", g), join(out, "wasm", g));
}
const root = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
await writeFile(
  join(out, "package.json"),
  JSON.stringify(
    {
      name: "mobile-pr-reviewer-action-runtime",
      private: true,
      description: "Runtime dependency of the bundled Action: the pinned Claude Code CLI only.",
      dependencies: { "@anthropic-ai/claude-code": root.dependencies["@anthropic-ai/claude-code"] },
    },
    null,
    2,
  ) + "\n",
);
console.log(`built ${out}`);
