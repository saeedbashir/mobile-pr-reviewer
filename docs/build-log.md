# Build log

Written at the end of each working session or milestone. It records what was built, what was measured, where Claude Code features were used and why, and what changed in the plan as a result. The plan asks for it as evidence of how the work was done.

## 13 November 2026: milestone 1, steps 1, 2 and 5, and milestone 0 tooling

Done in one Claude Code session (model Claude Opus 5.5, CLI 2.1.259), from the approved plan, version 7.

### Built

- **Repository hygiene.** TypeScript on Node 22, ESLint, Vitest, MIT licence, `.env.example`, and a CI workflow that runs lint, typecheck and tests with no key.
- **Finding schema.** No confidence field. Exported as draft-07 JSON Schema.
- **Rule registry.** Ids, one-line names and routing only; no rule text.
- **CLI wrapper.**
  - Explicit auth mode and an allowlisted child environment.
  - An empty working folder.
  - No tools and no MCP servers.
  - Bare mode with an API key; settings sources off plus safe mode with a subscription.
  - The budget cap and a process timeout as the only limits.
  - Every failure returned as a value.
- **Isolation probe and contract test.** Both run against the real CLI, and their raw outputs are replayed in keyless tests.
- **Parser** (tree-sitter), **change filter** and **grounding.**
- **Evaluation harness.**
  - Case format and loader, with the canary and the rule that test cases are never `ai-assisted`.
  - A shared prompt with nonce-named tags.
  - Configurations B0, B1 and C1. B1 and C1 refuse to run until rule files exist.
  - Resumable runs with raw outputs stored.
  - The scorer and the decision rule, in the form the plan fixed in section 7.
- **Yield spike tooling.**
  - `spike-fetch` lists merged pull requests and recovers their opening commits.
  - `spike-yield` runs B0 over them.
- **Documents.** ADR 2 draft, case format, rule file layout, and a guideline template for milestone 0.

Tests: 51, all passing without a key.

### Measured

- **Isolation** (`results/isolation/probe-2.1.259.json`).
  - With no flags, a call loaded 33 MCP servers and about 15,000 input tokens.
  - With the isolation flags it used about 1,000 tokens and loaded no MCP server.
  - `--safe-mode` also turned off auto-memory.
  - An empty `CLAUDE_CONFIG_DIR` lost the login.
  - The API-key reference with `--bare` was not run, because no key was available.
- **Contract** (`results/contract/contract-2.1.259.json`).
  - The result shape holds.
  - The budget cap stops a run.
  - The process timeout stops a run.
- **A side model.** Every call also sent about 900 tokens to `claude-haiku-4-5` until `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` was set. The contract test now fails if any model other than the requested one appears.
- **Unrecognised model.** CLI 2.1.259 does not recognise `claude-sonnet-5-5`, and reports its cost basis as `unknown`. The CLI's `total_cost_usd` for it is therefore not a reliable cost, and runs record tokens per model.
- **Opening commits** (`eval/realworld/openedx__openedx-app-ios/spike-prs.json`). For 50 merged Swift pull requests:
  - 45 opening commits were recovered and are still fetchable: 38 from commit dates and 7 from force-push events.
  - 5 could not be recovered.
  - 27 opening commits differ from the merged head.
  - GH Archive was not checked.
- **Repository activity.** `openedx/openedx-app-ios` merged 25 pull requests in the last six months, and its last 50 Swift pull requests span December 2024 to October 2026.
- **Yield on openedx-app-ios** (B0 at merged head, 50 pull requests, `eval/realworld/candidates.md`).
  - 4 SW-RETAIN-CYCLE findings in changed constructs, 3 of them distinct. That is about 250 pull requests for 20 findings.
  - No purchase findings, as expected for an app without purchase code.
  - About 4.1 million input tokens.
  - Two pull requests touching the same closure produced the same finding, so tier B needs deduplication across pull requests too.
  - **This codebase cannot carry the Swift rules alone.**

### Claude Code features used

- **Subagents.** An independent general-purpose agent reviewed the plan against the PDF before implementation, with no access to the planning conversation. External review passes were run in separate sessions.
- **Headless mode.** Every model call in the tool is `claude -p` with structured output, which is exam task 3.6.
- **Background tasks.** The 50-pull-request yield run ran in the background while the documents were written.
- **Not used:** plan mode, session resume, the Explore subagent. The plan already existed as a reviewed file, so there was nothing to plan interactively.

### Left for the owner

Milestone 0:

- Provenance notes, look-alike lists, coverage matrices and anchoring conventions for each rule, in `eval/guidelines/`.
- Ten timed cases.
- The two named people.
- Ownership confirmation.
- The pilot request.
- The exam task numbers.

Milestone 1:

- Steps 3, 4, 6 and 7: guidelines, demo app and development cases, the B0 run on them, and the audit. They depend on the milestone 0 work.
