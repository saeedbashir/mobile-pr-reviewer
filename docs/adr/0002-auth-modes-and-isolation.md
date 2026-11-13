# ADR 2: Two explicit auth modes, and how each call is isolated

> **Draft.** Written from the plan and the probe results so the evidence is in one place. The plan (section 8) says the owner writes every decision record: rewrite the argument and the rejected options in your own words before release.

Status: proposed, 13 November 2026. CLI 2.1.259.

## Context

The reviewer runs the Claude Code CLI headless, once per file or per pull request. Two kinds of user need to run it:

- A team or CI, with an API key billed per token.
- One developer on their own repositories, with their own Claude subscription instead of an API key.

Whatever the credential, the call reviews untrusted code. So it must load nothing from the machine it runs on or from the code under review: no hooks, no MCP servers, no project or user instructions, no memory, and no tools.

Three facts constrain the design:

- `--bare` gives the cleanest isolation but never reads a subscription login or OAuth token; it accepts an API key only.
- If `ANTHROPIC_API_KEY` is set, the CLI uses it in preference to a subscription. A developer with a key exported would be billed without noticing.
- The CLI process inherits the parent environment unless told otherwise, so in CI it would also see `GITHUB_TOKEN`.

## Decision

1. **The mode is an explicit input**, `api-key` or `subscription`, and never inferred.
2. **The child process gets an allowlisted environment.** It contains basic process variables, proxy and certificate settings, and only the credential the mode needs. `GITHUB_TOKEN` never reaches it, and in subscription mode no API key or auth token does either.
3. **Both modes:**
   - The working directory is an empty temporary folder, never the checkout.
   - `--tools ""` and `--strict-mcp-config` are set.
   - `--system-prompt-file` replaces the default system prompt with the rule pack.
   - The prompt goes on stdin.
   - `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` and `DISABLE_AUTOUPDATER=1` are set.
4. **API key:** `--bare`.
5. **Subscription:** `--setting-sources ""` and `--safe-mode`.
6. **Limits:** `--max-budget-usd` and a process timeout. `--max-turns` is not used, because it is not enforced for structured-output calls.

## Evidence

From `results/isolation/probe-2.1.259.json`: one tiny structured-output call per variant, with the counts read from the CLI's own init event and result.

| Variant | Input tokens | MCP servers | Skills listed | Plugins | Auto-memory | Result |
|---|---|---|---|---|---|---|
| No isolation flags | 15,288 | 33 | 29 | 1 | on | success |
| `--tools ""`, `--strict-mcp-config`, `--setting-sources ""` | 1,003 | 0 | 16 | 0 | on | success |
| The same plus `--safe-mode` | 1,003 | 0 | 16 | 0 | **off** | success |
| The same with an empty `CLAUDE_CONFIG_DIR` | 0 | 0 | 15 | 0 | on | **Not logged in** |
| API key with `--bare` | not run | | | | | no API key was available |

Reading the table:

- **Without flags,** a call loads the user's 33 MCP servers and about 15,000 tokens of instructions and tool definitions. A naive script would review code with all of that present.
- **With the flags,** the prompt shrinks to about 1,000 tokens, the replaced system prompt plus the one structured-output tool, and no MCP server connects.
- **`--safe-mode`** adds one measurable thing: auto-memory is switched off. The token count does not move, because the empty working folder has no memory yet. It is kept because it closes that path whatever the folder.
- **Skills are still listed** with `--safe-mode`, 16 of them, which look like the CLI's built-in ones. They are not in the prompt (the token count is unchanged) and cannot be invoked, since there are no tools. This does not match the CLI help's description of `--safe-mode`, so it is recorded here rather than assumed.
- **An empty `CLAUDE_CONFIG_DIR`** loses the login on macOS, where the credential is tied to the config folder. It is rejected for local use. It may still work in CI together with `CLAUDE_CODE_OAUTH_TOKEN`, which was not tested because no token was generated.

Two further findings from the contract test (`results/contract/contract-2.1.259.json`):

- **A side model.** Without `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`, every call also sent about 900 tokens to `claude-haiku-4-5`. With it set, only the requested model is called. The contract test now fails if any other model appears.
- **An unrecognised model.** CLI 2.1.259 does not recognise `claude-sonnet-5-5`: it prints `unrecognized_model` and reports the cost basis as `unknown`. So for this model `total_cost_usd` is not a reliable cost. Results record tokens per model, and cost decisions are made from tokens and published prices.

## Options rejected

- **Inferring the mode from the environment.** This silently bills an exported API key.
- **Passing the parent environment through.** This leaks `GITHUB_TOKEN` and any other secret in CI.
- **Bare mode for everyone.** This rules out subscription use, which was a stated requirement.
- **An empty `CLAUDE_CONFIG_DIR` for subscription mode.** This loses the login on macOS.
- **Relying on `--max-turns`.** It is accepted but not enforced for structured-output calls.

## Consequences

- Subscription mode is close to bare mode but not proven equal to it: the bare-mode reference was not run. It must be run once an API key is available, and this record updated with the numbers.
- Admin-managed settings on a company machine apply in every mode. The tool cannot remove them.
- The isolation is re-checked by `npm run probe:isolation` and `npm run probe:contract` on every CLI version change.
- Published results come from API-key mode (plan section 5). Subscription mode is for development and personal use.
