import { runAction } from "./action.js";

// Entry point for action.yml. Always exits 0: the check, not the exit code,
// carries the result, and a review can never block a merge.
const r = await runAction({ env: process.env, cwd: process.env.GITHUB_WORKSPACE || process.cwd() });
console.log(r.summary);
process.exit(0);
