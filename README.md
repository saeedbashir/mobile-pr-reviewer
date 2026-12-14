# mobile-pr-reviewer

[![ci](https://github.com/saeedbashir/mobile-pr-reviewer/actions/workflows/ci.yml/badge.svg)](https://github.com/saeedbashir/mobile-pr-reviewer/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/saeedbashir/mobile-pr-reviewer)](https://github.com/saeedbashir/mobile-pr-reviewer/releases)
[![licence: MIT](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

**AI review for Swift and React Native pull requests, focused on mobile bugs that linters miss.**

For teams shipping iOS or React Native apps who want a second look for memory leaks, stale data and lost purchases on every pull request. It adds a comment on the exact line, quoting the code it relies on, and it never blocks a merge.

On the [demo pull request](https://github.com/saeedbashir/mobile-pr-reviewer-demo/pull/2) it found all three planted bugs plus a real one nobody planted, left the safe look-alike alone, and cost 4 cents. It is **experimental** and supports human review rather than replacing it: see [how accurate it is](#how-accurate-is-it).

<p align="center"><img src="docs/images/example-comment.png" width="720" alt="A mobile-pr-reviewer comment on a Swift pull request: the NotificationCenter block observer uses self strongly, so deinit never runs and the view model leaks, with a suggested fix."></p>

<p align="center"><sub>A comment from the <a href="https://github.com/saeedbashir/mobile-pr-reviewer-demo/pull/2">demo pull request</a>.</sub></p>

## What it catches

Four rules ship. Each is off until your workflow names it.

**SW-RETAIN-CYCLE: `self` captured strongly by something `self` keeps.**
```swift
observer = NotificationCenter.default.addObserver(forName: .presenceChanged, object: nil, queue: .main) { _ in
    self.reload()   // self keeps the observer, the observer keeps self: deinit never runs
}
```

**RN-EFFECT-CLEANUP: a listener, subscription or timer in an effect with no cleanup.**
```tsx
useEffect(() => {
  const sub = AppState.addEventListener('change', onChange);
  // no `return () => sub.remove()`: one more listener each time orderId changes
}, [orderId]);
```

**RN-ASYNC-RACE: a slow, older response overwrites a newer one.**
```tsx
async function onChangeText(text: string) {
  setResults(await searchProducts(text));   // "ab" can arrive after "abc" and win
}
```

**IAP-TXN-LIFECYCLE: a purchase finished too early, or never.**
```swift
case .success(let verification):
    let transaction = try checkVerified(verification)
    await transaction.finish()          // finished before the content is granted: a crash here loses the purchase
    await grantContent(for: transaction)
```

It is designed to leave the safe versions alone: `[weak self]`, an effect that returns its cleanup, a request that checks it is still the latest, an object that lives as long as the app.

Each rule file in [rules/](rules/) states exactly what is reported, what is not, the official documentation it rests on, and its known gaps.

## Quick start

Add [docs/examples/workflow.yml](docs/examples/workflow.yml) to your repository as `.github/workflows/mobile-pr-reviewer.yml`, and add an `ANTHROPIC_API_KEY` repository secret. The core of it:

```yaml
permissions:
  contents: read
  pull-requests: write
  checks: write
jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: saeedbashir/mobile-pr-reviewer@v0.2.1
        with:
          rules: SW-RETAIN-CYCLE,IAP-TXN-LIFECYCLE,RN-EFFECT-CLEANUP,RN-ASYNC-RACE
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
```

- **Your own Claude plan instead of an API key:** for your own repositories, set `auth_mode: subscription` and pass `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`) instead. See [signing in](docs/usage.md#signing-in-to-claude).
- **Cost:** about 0.16 USD per commit reviewed, measured over 119 real commits with Claude Sonnet 5.5 at API prices. A token cap per review (`max_run_tokens`) stops a large pull request from running up a bill.
- **Using it day to day:** choosing rules, silencing a wrong finding, cost limits and troubleshooting are in the [usage guide](docs/usage.md).
- **It never blocks a merge.** The check is always neutral; findings are comments, not failures.
- **On each push** it reviews only what changed since its last review, does not repeat a comment it has already made, and says when an earlier finding is no longer detected.
- **Start with `dry_run: true`** to see the findings in the job summary before any comment is posted.

## How it works

1. On each pull request, it reads the changed Swift, TypeScript and JavaScript files. Tests, mocks and generated code are skipped.
2. Claude reviews them against the written criteria of the rules you turn on, and nothing else: no style or naming advice.
3. **Findings are checked in code, not trusted.** The quoted code must exist in the file near the cited line, and the finding must touch lines the pull request changed, or it is dropped.
4. It posts each finding as a comment on its line, with a summary and a neutral check.

Anthropic's managed Code Review and the [Claude Code GitHub Action](https://github.com/anthropics/claude-code-action) are the simpler route if you want broad AI review. This is narrower: a mobile rule pack, where each rule has written criteria, look-alikes it must ignore, and the documentation it rests on.

## Configuration

The main inputs; all of them, with defaults, are in [action.yml](action.yml).

| Input | Default | What it does |
|---|---|---|
| `rules` | none | Comma-separated rule ids to run |
| `min_severity` | `low` | Drop findings below `medium` or `high` |
| `comment_cap` | `10` | Inline comments per run; the rest go into the summary |
| `group_threshold` | `3` | A rule that fires this often gets one comment listing the rest |
| `max_files` | `40` | Files reviewed per run; the rest are listed as not reviewed |
| `max_run_tokens` | `1000000` | Token cap for one review; when spent, the review is marked partial |
| `auth_mode` | `api-key` | `api-key` (`ANTHROPIC_API_KEY`) or `subscription` (`CLAUDE_CODE_OAUTH_TOKEN`, your own plan) |
| `dry_run` | `false` | Write the summary only, no inline comments |
| `model` | `claude-sonnet-5-5` | The Claude model |

## Security and data

- **Sent to Anthropic:** the full content of each changed file, with the line numbers the pull request changed. Not the pull request's title or description, and no other files. No transcript is kept on the runner.
- **The model has no tools.** It cannot run commands or read files, and it runs in an empty folder, never your checkout. Pull request text that tries to give it instructions is wrapped and declared as data.
- **The GitHub token never reaches the model**, which gets an allowlisted environment with no CI secrets.
- **Comments are sanitised:** secrets are redacted, links removed, mentions defused, and `suggestion` blocks turned into plain code, so a comment cannot carry a one-click change.
- **Rules ship with the Action version**, so a pull request cannot edit the rules it is judged by.

The full [threat model](docs/threat-model.md) lists each defence and where it is in the code.

## Good to know

- **It speaks up only about the four bugs above,** and only on lines your pull request changed, after checking that the code it quotes is really there.
- **It is a second pair of eyes, not a gate.** A review with no findings does not prove there are no bugs, and the same code can get different results on different runs.
- **It reviews one pull request at a time.** A bug whose cause is in a file the pull request did not change can be missed.
- **Very large pull requests are reviewed in part:** up to about 300,000 characters of code per review. The rest is listed under "Not reviewed" and picked up on a later push. Tests, mocks and generated code are skipped.
- **Fork and Dependabot pull requests are skipped**, because GitHub gives them no secrets. The job summary says so.

More detail is in the [usage guide](docs/usage.md).

## How accurate is it?

**Quiet, and narrow.** It is built to stay silent unless it is fairly sure, and on everyday pull requests it mostly is silent:

- **On 300 recent pull requests from 15 open-source apps it had never seen,** the four shipped rules posted 7 findings. 1 was a real bug, 5 were plausible (the pattern was there, but harm was unlikely or the code was older than the pull request), and 1 was a false alarm.
- **On the [demo pull request](https://github.com/saeedbashir/mobile-pr-reviewer-demo/pull/2)** it catches the 3 planted bugs and the real leak in every run, and v0.2.1 leaves the safe look-alike alone.
- **The findings were labelled by Claude, not by a person.** In the later checks, two Claude agents labelled each finding blind, and a finding counted as real only if both agreed.

So it will not flood your reviews, but it will not catch much either. Precision and recall per rule have not been measured. Every result, good and bad, is in [docs/results.md](docs/results.md). Start with `dry_run: true` and judge it on your own code.

## Roadmap

- **Five more rules are written but not shipped:** main-thread UI updates, task lifetimes, SwiftUI ownership, swallowed errors and secret storage. On 200 new pull requests, four of them never fired. Swallowed errors did fire, but could not tell a real bug from a deliberate best-effort call, even after it was narrowed ([v0.3.0 check](docs/rule-check-v030.md), [version 2 check](docs/rule-check-err-swallowed-v2.md)).
- **More context, tried once.** A check that shows each finding excerpts from other files was built and tried on 41 labelled findings. It helped retain cycles, keeping all 7 true leaks and dropping 5 of 6 false alarms. It did not help swallowed errors. It is not in the Action ([trial](docs/context-check-trial.md), [ADR 12](docs/adr/0012-context-check.md)). Purchases unlocked without a verified receipt still need a cross-file pass ([ADR 9](docs/adr/0009-cross-file-rule-deferred.md)).
- **Measured accuracy** per rule, from real bug fixes in public projects ([protocol](docs/bug-fix-test-protocol.md)). Not scheduled.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Found a false positive? The [issue form](https://github.com/saeedbashir/mobile-pr-reviewer/issues/new?template=false-positive.yml) turns it into a test case.

```bash
npm ci
npm test                         # about 235 tests, no key, no model calls
MPR_AUTH_MODE=subscription npm run probe:contract    # the CLI contract, a few cents of usage
MPR_AUTH_MODE=subscription npm run eval:run -- --config B0 --set dev --rules SW-RETAIN-CYCLE
npm run eval:score -- results/runs/<run-id>
```

`MPR_AUTH_MODE` is required and never guessed: `api-key` uses `ANTHROPIC_API_KEY`; `subscription` uses your own Claude login. Both call the same model, and every run records which mode it used.

- [Project status](docs/project-status.md): what is built, the six review configurations, development numbers and maintainer notes.
- [Writing a rule](docs/rule-writing-guide.md).
- [Decision records](docs/adr/): why the model has no tools, why there is no linter stage, why precision comes before coverage.
- [Build log](docs/build-log.md): built with Claude Code; the decision records are where the author's own judgement is argued.

## Licence

MIT.
