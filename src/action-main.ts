import { runAction } from "./action.js";
import { ParsedFile } from "./parse.js";

// Self-test for the bundle: proves the parser and its grammars load.
if (process.env.MPR_SELFTEST === "1") {
  const swift = await ParsedFile.parse("final class A {\n  func f() {\n    x()\n  }\n}\n", "swift");
  const tsx = await ParsedFile.parse("export function C() {\n  useEffect(() => {\n    x();\n  }, []);\n}\n", "tsx");
  console.log(`selftest ${swift.constructAt(3).kind} ${tsx.constructAt(3).kind}`);
  process.exit(0);
}

// Entry point for action.yml. Always exits 0: the check, not the exit code,
// carries the result, and a review can never block a merge.
const r = await runAction({ env: process.env, cwd: process.env.GITHUB_WORKSPACE || process.cwd() });
console.log(r.summary);
process.exit(0);
