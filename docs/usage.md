# Using mobile-pr-reviewer

For teams adding it to a repository. Setup is in the [README](../README.md#quick-start); every input is in [action.yml](../action.yml).

## Choosing rules

Every rule is off until your workflow lists it. Start with the rules that match your code:

| Your app | Start with |
|---|---|
| Swift / iOS | `SW-RETAIN-CYCLE` |
| React Native | `RN-EFFECT-CLEANUP,RN-ASYNC-RACE` |
| Sells in-app purchases (either) | add `IAP-TXN-LIFECYCLE` |

Run with `dry_run: true` for a week if you want to see what it would say before it comments inline: findings go to the summary comment only.

## Pinning a version

`saeedbashir/mobile-pr-reviewer@v0.2.0` pins a release. `@v0` follows the latest 0.x release, so you get fixes without editing the workflow. For the strictest supply-chain policy, pin the full commit hash of a release.

## Signing in to Claude

| Mode | Secret | For |
|---|---|---|
| `auth_mode: api-key` (default) | `ANTHROPIC_API_KEY` | Teams. Billed to your Anthropic account |
| `auth_mode: subscription` | `CLAUDE_CODE_OAUTH_TOKEN`, from `claude setup-token` | One person's repositories, on their own Claude plan |

## When it runs, and when it does not

- On a pull request being opened, pushed to, reopened or marked ready for review.
- **Skipped:** draft pull requests, pull requests from forks, and Dependabot pull requests (GitHub gives them no secrets). The job ends green with a summary saying why.
- **On each push** it reviews only the files changed since its last review, never repeats a comment it already made, and lists earlier findings that are no longer detected.
- **Skipped files:** tests, mocks, generated code and anything under `build/`. Precisely: folders named `tests`, `__tests__`, `e2e` or ending in `Tests`, Swift files ending in `Tests.swift` or `Mock.swift`, and any `build/` folder in any letter case, so a hand-written `Build/` source folder is skipped too. They are listed under "Not reviewed" in the summary, as are files over `max_files` and files left out to keep one review within the model's limit.

## Reading a finding

Each comment names the rule and a severity (high, medium, low), explains the defect on that line, and suggests a fix. It quotes code that the Action checked exists at that spot; a finding whose quote is not in the file is dropped before posting.

The check is always neutral. A finding never blocks a merge; it asks a reviewer to look.

Read the explanation before changing code. Very rarely, the reviewer reports something while its own explanation says it is not a bug: a search of 3,569 saved findings found one.

## When a finding is wrong

- **For one line:** add `// mpr-ignore RULE-ID` on the flagged line or the line above it. The finding is not posted again.
- **For a whole rule:** remove it from `rules`.
- **For low-severity noise:** set `min_severity: medium`.
- **Please report it** with the [false-positive form](https://github.com/saeedbashir/mobile-pr-reviewer/issues/new?template=false-positive.yml). Each report becomes a look-alike case the rule is tested against, which is how the v0.1.1 fix happened.

## Controlling cost

A review costs about 0.16 USD per commit with Claude Sonnet 5.5 at API prices (measured over 119 real commits; the demo pull request cost 0.04 USD). Limits:

- `max_run_tokens` (1 million by default): no new model call starts once a review has used this many tokens; the review is marked partial. The cap is checked before each call, so a review can go over it by the calls already running.
- `max_files` (40): files beyond this are listed as not reviewed and picked up on a later push.
- **Review size:** one review reads at most 300,000 characters of code, about 130,000 tokens. Files that would take it over are left out, listed as not reviewed and picked up on a later push. Without this, a large pull request was too long for the model, and nothing was reviewed.
- `timeout_ms`: per call.
- The workflow's `concurrency` group cancels a review when a newer push arrives.

## Troubleshooting

| You see | Check |
|---|---|
| "no ANTHROPIC_API_KEY was provided" | The secret exists in this repository (Settings → Secrets and variables → Actions) and the workflow passes it under `env` |
| No comments, summary says 0 findings | Nothing matched the listed rules on the changed lines. Findings on lines the pull request did not change are filtered out by design |
| `Resource not accessible by integration` | The workflow's `permissions` include `pull-requests: write` and `checks: write` |
| "invalid input rules" | A rule id is misspelled, or is one still in development (only the four version 1 rules are accepted) |
| The review is marked partial | It hit `max_run_tokens` or a timeout; raise the limit or split the pull request |
