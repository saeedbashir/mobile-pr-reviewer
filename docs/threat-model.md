# Threat model

One page, plan section 6. Status: version 1 as built on 13 November 2026.

## What the Action handles

- **The code and text of a pull request, which may be hostile.** It goes to a model that writes comments under the bot's name.
- **Two credentials:** a Claude credential (API key or OAuth token) and a GitHub token that can write comments and checks.

## Defences

| Threat | Defence | Where |
|---|---|---|
| Text in the pull request tells the model to run commands or read files | The model has no tools (`--tools ""`), no MCP servers, and runs in an empty temporary folder, never the checkout | `src/claude.ts` |
| The pull request edits the review rules | Rules ship with the Action version, not with the reviewed repository, so no branch of it can change them | `action.yml`, `rules/` |
| Injected text poses as instructions | File content is wrapped in tags named with a random nonce, and declared to be data | `src/prompt.ts` |
| The model invents code or lines | Grounding: quoted evidence must be in the file within three lines of the cited range; the verifier's quote is checked line by line | `src/grounding.ts`, `eval/configs.ts` |
| The Claude CLI sees the GitHub token or other CI secrets | The CLI gets an allowlisted environment: no `GITHUB_TOKEN`, no other secrets | `childEnv` in `src/claude.ts` |
| The wrong Claude credential is used and billed | The credential source in the CLI's init event must match the chosen mode, or the call fails | `src/claude.ts` |
| Reviewed code persists on the runner or laptop | `--no-session-persistence`: no transcript is written | `src/claude.ts` |
| A comment leaks a secret found in the code | A secret scan redacts keys and tokens before posting | `redactSecrets` in `src/github.ts` |
| A comment carries a phishing link, a mention or a one-click change | Links and markdown links are removed, mentions defused, `suggestion` blocks turned into plain code | `sanitise` in `src/github.ts` |
| Git commands change the repository | Only read-only git subcommands are allowed | `src/action.ts`, `scripts/review-local.ts` |
| A fork or Dependabot pull request | No secrets reach it; the Action writes a job summary and exits successfully | `src/action.ts` |
| Anyone who can comment plants markers to skip review or suppress findings | Markers are read only from comments by the Action's own login (`bot_login`); fingerprints only from its inline comments | `src/action.ts` |
| An outage, a timeout, a failed verifier call or a spent budget | The check is neutral and never blocks a merge. Partial reviews say so, post nothing unverified, and do not move the last-reviewed commit | `src/action.ts` |

## What remains

- **A hostile pull request can still persuade the model to report nothing.** Grounding and the verifier stop invented findings, not missing ones. The injection cases in the test set measure this; their numbers come with the frozen run.
- **A hostile pull request can shape the wording of a comment posted under the bot's name,** within the sanitising above.
- **A finding text a pull request author could predict:** fingerprints are deterministic. That no longer matters, because only the bot's own comments count.
- **A person with push access can change the workflow file**, because on `pull_request` it comes from the pull request. That is a committer, not an injected string. The defence is branch protection and code owners on `.github/workflows/`, not this tool.
- **Admin-managed Claude Code settings on a runner apply in every mode.** The tool cannot remove them.
- **The API-key mode's isolation is not yet measured.** It is expected to match, but the bare-mode reference run needs an API key (ADR 2).
