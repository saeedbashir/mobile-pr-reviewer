# ADR 2: Two explicit auth modes, and how each call is isolated

> **Draft.** Written from the plan and the probe results so the evidence is in one place. The plan (section 8) says the owner writes every decision record: rewrite the argument and the rejected options in your own words before release.

Status: proposed (draft). CLI 2.1.259. Becomes accepted when the owner has rewritten it.

## Context

The reviewer runs the Claude Code CLI headless. Two kinds of user need to run it:

- A team or CI, with an API key billed per token.
- One developer on their own repositories, with their own Claude subscription instead of an API key.

Whatever the credential, the call reviews untrusted code. So it must load nothing from the machine or from the code under review: no hooks, no MCP servers, no project or user instructions, no memory, and no tools.

Three facts constrain the design:

- `--bare` gives the cleanest isolation but never reads a subscription login or OAuth token; it accepts an API key only.
- If `ANTHROPIC_API_KEY` is set, the CLI uses it in preference to a subscription. A developer with a key exported would be billed without noticing.
- The CLI inherits the parent environment unless told otherwise, so in CI it would also see `GITHUB_TOKEN`.

## Decision

1. **The mode is an explicit input**, `api-key` or `subscription`, and never inferred.
2. **The child process gets an allowlisted environment.** It contains basic process variables, proxy and certificate settings, and only the credential the mode needs. `GITHUB_TOKEN` never reaches it, and in subscription mode no API key or auth token does either.
3. **The credential actually used is checked on every call.** The CLI runs with `--output-format stream-json --verbose`, because only its init event reports `apiKeySource`.
   - A call with no init event fails as `no-init`.
   - A call whose source does not match the mode fails as `auth-mismatch`. The expected values are `ANTHROPIC_API_KEY` in api-key mode and `none` in subscription mode.
   - The source is recorded with each call.
   - **Only `none` with a local subscription login has been observed.** `ANTHROPIC_API_KEY` under `--bare`, and `none` with `CLAUDE_CODE_OAUTH_TOKEN` in CI, are expected values that have not been seen. If either is wrong, every call in that mode fails as `auth-mismatch`, which is not retried. Confirm both with the bare-mode reference run and one OAuth-token run before relying on them.
4. **Both modes:**
   - The working directory is an empty temporary folder, never the checkout.
   - `--tools ""` and `--strict-mcp-config` are set.
   - `--system-prompt-file` replaces the default system prompt.
   - The prompt goes on stdin.
   - `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` and `DISABLE_AUTOUPDATER=1` are set.
5. **API key:** `--bare`.
6. **Subscription:** `--setting-sources ""` and `--safe-mode`.
7. **Limits:** the process timeout, and the harness's cap on tokens per run. `--max-turns` is not used. `--max-budget-usd` is passed, but it is not a spend limit; see below.
   - The cap counts input and output tokens, and defaults to 2 million (`--max-run-tokens`).
   - It is checked before each job starts, so a run can overshoot by up to the concurrency, four calls by default.

## Evidence

From `results/isolation/probe-2.1.259.json`, one tiny structured-output call per variant, with counts from the CLI's init event and result:

| Variant | Input tokens | Tools | MCP servers | Skills listed | Plugins | Auto-memory | Result |
|---|---|---|---|---|---|---|---|
| No isolation flags | 15,891 | 72 | 33 | 29 | 1 | on | success |
| `--tools ""`, `--strict-mcp-config`, `--setting-sources ""` | 1,003 | 1 | 0 | 16 | 0 | on | success |
| The same plus `--safe-mode` | 1,003 | 1 | 0 | 16 | 0 | **off** | success |
| The same with an empty `CLAUDE_CONFIG_DIR` | 0 | 1 | 0 | 15 | 0 | on | **Not logged in** |
| API key with `--bare` | not run | | | | | | no API key was available |

Reading the table:

- **Without flags,** a call loads 33 MCP servers and 72 tools, about 15,900 tokens of input.
- **With the flags,** the input is about 1,000 tokens: the replaced system prompt plus the one structured-output tool.
- **`--safe-mode`** adds one measurable thing: auto-memory is switched off. It is kept because it closes that path whatever the working folder.
- **Skills are still listed** with `--safe-mode`, 16 of them. These numbers cannot say whether their descriptions reach the prompt: the two isolated variants list the same skills, so their equal token counts say nothing about skills. What is known is that no skill can run, since the model has no tools. This differs from the CLI help's description of `--safe-mode` and is recorded rather than assumed.
- **An empty `CLAUDE_CONFIG_DIR`** loses the login on macOS. It was not tested with `CLAUDE_CODE_OAUTH_TOKEN`, because no token was generated.

From the contract test (`results/contract/contract-2.1.259.json`, with redacted recordings in `eval/recorded/contract/`):

- **Shape, credential and timeout.** The result has the fields the wrapper reads. The init event reports `apiKeySource: "none"` in subscription mode. The process timeout stops a run.
- **No side model.** With `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`, only the requested model is called, and the contract test fails if any other appears. During development, before that variable was set, calls also sent about 900 tokens to `claude-haiku-4-5`. That was observed in a contract run whose output was later overwritten, so it is not recorded.
- **`--max-budget-usd` is not a spend limit.** A call capped far below its cost spent the same 52 output tokens as the uncapped call, and was then marked `error_max_budget_usd` with its output discarded. The CLI checks the budget after the model call. So the harness does not retry a budget failure (it would only pay again), and spend is limited by its token cap and the process timeout.
- **Unrecognised model.** CLI 2.1.259 does not recognise `claude-sonnet-5-5`: it prints `unrecognized_model` and reports the cost basis as `unknown`. The CLI's `total_cost_usd` is therefore not a reliable cost. `src/cost.ts` computes cost from token counts and published prices, and the scorer reports both figures.
  - Cache writes are priced separately for five-minute and one-hour entries, using the split in the result's usage, because the CLI was seen writing one-hour entries.
  - The cache-write prices are derived from the input price, not published. `PRICES_SOURCE` says where each price came from.

## Options rejected

- **Inferring the mode from the environment.** This silently bills an exported API key.
- **Passing the parent environment through.** This leaks `GITHUB_TOKEN` and other CI secrets.
- **Bare mode for everyone.** This rules out subscription use, which was a stated requirement.
- **An empty `CLAUDE_CONFIG_DIR` for subscription mode.** This loses the login on macOS.
- **`--output-format json`.** It omits the init event, so the credential actually used could not be checked.
- **Relying on `--max-turns` or `--max-budget-usd` to bound spend.** The first is not enforced for structured-output calls; the second acts only after the work is paid for.

## Consequences

- Subscription mode is close to bare mode but not proven equal. The bare-mode reference must be run once an API key is available, and this record updated with the numbers.
- Admin-managed settings on a company machine apply in every mode.
- The isolation is re-checked by `npm run probe:isolation` and `npm run probe:contract` on every CLI version change. Their outputs record counts, not the developer's paths or local tool names.
- Published results come from API-key mode (plan section 5).
