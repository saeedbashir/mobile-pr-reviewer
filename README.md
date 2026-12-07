# mobile-pr-reviewer

[![ci](https://github.com/saeedbashir/mobile-pr-reviewer/actions/workflows/ci.yml/badge.svg)](https://github.com/saeedbashir/mobile-pr-reviewer/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/saeedbashir/mobile-pr-reviewer)](https://github.com/saeedbashir/mobile-pr-reviewer/releases)
[![licence: MIT](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

**An experimental AI reviewer for Swift and React Native pull requests. It looks for mobile bugs that linters often miss, and publishes its results, good and bad.**

It supports human review and does not replace it. On real code it had not seen, none of its shipped rules' 8 findings was confirmed true ([results](#results-so-far)), so expect false positives.

It looks for a short list of bugs that can leak memory, show stale data or lose a purchase: a view model that never deallocates, a listener added on every render, a stale search response that overwrites a newer one, and a purchase finished before the content is delivered. Each finding is a comment on the exact line, quoting the code it relies on.

<p align="center"><img src="docs/images/example-comment.png" width="720" alt="A mobile-pr-reviewer comment on a Swift pull request: the NotificationCenter block observer uses self strongly, so deinit never runs and the view model leaks, with a suggested fix."></p>

<p align="center"><sub>From the <a href="https://github.com/saeedbashir/mobile-pr-reviewer-demo/pull/2">demo pull request</a>: three planted bugs and one real one found, the safe look-alike left alone, for 0.04 USD.</sub></p>

## What it catches

Four rules ship in version 1. Each is off until your workflow names it.

**SW-RETAIN-CYCLE: `self` captured strongly by something `self` keeps.**
```swift
observer = NotificationCenter.default.addObserver(forName: .presenceChanged, object: nil, queue: .main) { _ in
    self.reload()   // self keeps the observer, the observer keeps self: deinit never runs
}
```

**RN-EFFECT-CLEANUP: a listener, subscription or timer in an effect with no cleanup.**
```tsx
useEffect(() => {
  AppState.addEventListener('change', onChange);   // no return () => sub.remove(): one more listener each time orderId changes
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

It is designed to leave the safe versions alone (`[weak self]`, an effect that returns its cleanup, a request that checks it is still the latest). Every rule has look-alike development cases that must not be flagged, but passing those has not prevented [false positives on real code](eval/realworld/heldout-1.md).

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
      - uses: actions/checkout@v6
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: saeedbashir/mobile-pr-reviewer@v0.2.0
        with:
          rules: SW-RETAIN-CYCLE,IAP-TXN-LIFECYCLE,RN-EFFECT-CLEANUP,RN-ASYNC-RACE
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
```

- **Cost:** about 0.16 USD per commit reviewed, measured over 119 real commits with Claude Sonnet 5.5 at API prices. A token cap per review (`max_run_tokens`) stops a large pull request from running up a bill.
- **Using it day to day:** choosing rules, silencing a wrong finding, cost limits and troubleshooting are in the [usage guide](docs/usage.md).
- **It never blocks a merge.** The check is always neutral; findings are comments, not failures.
- **On each push** it reviews only what changed since its last review, does not repeat a comment it has already made, and says when an earlier finding is no longer detected.

See it on a real pull request: [the demo](https://github.com/saeedbashir/mobile-pr-reviewer-demo/pull/2) plants three bugs next to a safe look-alike. It found all three, plus one real bug nobody planted, and left the look-alike alone. The [first run](https://github.com/saeedbashir/mobile-pr-reviewer-demo/pull/1), on v0.1.0, flagged the look-alike; that led to the v0.1.1 fix.

## Results so far

Honest about what is and is not measured yet:

- **On 100 new pull requests from five open-source apps (v0.2.0's rules): 1 finding, and it was false.** All 100 were reviewed. The rules almost never fired, so this says little about their accuracy, and nothing about purchases, effect cleanup or retain cycles, which had no findings. **The finding was labelled by Claude, not by a person.** ([new-project check](docs/new-project-check.md#result))
- **On code the rules had not seen: none of the shipped rules' 8 findings was confirmed true** (1 plausible, 7 false). That is from 296 public pull requests in six codebases, with the rules frozen first. Five of the false ones flagged objects meant to live as long as the app. The unshipped ERR-SWALLOWED rule had 3 true and 4 false. An AI reviewer labelled the findings; the owner then corrected and reviewed the labels after seeing the results, so they are not independent human labels. The sample is small. Expect false positives, and try `dry_run` first. ([held-out results](eval/realworld/heldout-1.md))
- **On tuning code:** 27 distinct findings in 119 commits from four private apps; an AI labeller judged 23 true, 4 plausible and none false. On 63 public pull requests (Open edX iOS and Bluesky) it posted 5: 1 true, 3 plausible, 1 false. ([summary](results/realworld-summary.md))
- **Against linters:** on the same bug cases, SwiftLint and ESLint caught 2 of 40, both by accident. ([baseline](results/dev/linter-baseline.md))
- **Injected bugs:** 24 of 24 found in real files.
- **Not yet measured:** the published accuracy figures (recall and precision per rule) will come from real bug fixes in public projects and from new pull requests, with the version 2 rules frozen first. Version 1 will not get a test-set run ([decision](docs/adr/0011-bug-fix-test-set.md)). Except for the held-out result, the real-code figures above are from tuning windows, where rules were changed after seeing the results.

How often it finds something depends heavily on the codebase: some apps had a finding every few commits, Bluesky's 30 pull requests had none.

## Why this instead of a general AI reviewer

Anthropic's managed Code Review and the [Claude Code GitHub Action](https://github.com/anthropics/claude-code-action) are the simpler route if you want broad AI review. This project does something narrower:

- **A mobile rule pack**, each rule with written criteria, look-alikes it must ignore, and the documentation it rests on.
- **Findings are checked in code, not trusted.** The quoted evidence must exist in the file near the cited line, and the finding must touch lines the pull request changed, or it is dropped.
- **Results are published, good and bad**, along with the evaluation harness. Recall and precision per rule will follow the version 2 tests.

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
| `dry_run` | `false` | Write the summary only, no inline comments |
| `model` | `claude-sonnet-5-5` | The Claude model |

## Security and data

- **Sent to Anthropic:** the full content of each changed file, with the line numbers the pull request changed. Not the pull request's title or description, and no other files. No transcript is kept on the runner.
- **The model has no tools.** It cannot run commands or read files, and it runs in an empty folder, never your checkout. Pull request text that tries to give it instructions is wrapped and declared as data.
- **The GitHub token never reaches the model**, which gets an allowlisted environment with no CI secrets.
- **Comments are sanitised:** secrets are redacted, links removed, mentions defused, and `suggestion` blocks turned into plain code, so a comment cannot carry a one-click change.
- **Rules ship with the Action version**, so a pull request cannot edit the rules it is judged by.

The full [threat model](docs/threat-model.md) lists each defence and where it is in the code.

## Limitations

- **One review can miss a real bug, and the same code can get different results.** On one real leak, version 1's rules found the bug in only 55 of 90 reviews ([results](results/dev/README.md)). Do not treat a review with no findings as proof that there are no bugs.
- Very rarely, the reviewer reports something while its own explanation says it is not a bug. A search of 3,569 saved findings found one. Read each explanation before changing code.
- Fork and Dependabot pull requests get no secrets, so they are skipped (with a job summary saying so).
- One pull request at a time: a bug whose evidence spans files outside the change can be missed. The cross-file pass is not built.
- Test and generated files are skipped: folders named `tests`, `__tests__`, `e2e` or ending in `Tests`, Swift files ending in `Tests.swift` or `Mock.swift`, and any `build/` folder. A hand-written `Build/` source folder would be skipped and listed under "Not reviewed".
- The token cap is checked before each call, so a review can overshoot it by the calls already running.
- **Very large pull requests are only partly reviewed.** One review reads at most 300,000 characters of code. The rest is listed under "Not reviewed" and picked up on a later push.

## Roadmap

Five more rules have criteria and development cases, and run in the evaluation harness, but the Action refuses them until each has a frozen test set and labelled real findings:

- **SW-MAIN-THREAD:** UI state changed off the main thread, or blocking work on it.
- **SW-TASK-LIFETIME:** a stored task that loops forever while holding `self`.
- **SW-SWIFTUI-OWNERSHIP:** a SwiftUI view that owns or creates its model the wrong way.
- **ERR-SWALLOWED:** an error silently dropped on a write, purchase or auth path. It produced most real-code findings so far.
- **RN-SECRET-STORAGE:** a secret stored or shipped where it can be read. Needs a rewrite first.

Before that, version 2 of the shipped rules, then its [bug-fix test](docs/adr/0011-bug-fix-test-set.md) and published numbers. Later, a cross-file pass for purchases unlocked without a verified receipt.

## For contributors and evaluators

See [CONTRIBUTING.md](CONTRIBUTING.md), and the [bug-fix test protocol](docs/bug-fix-test-protocol.md) for how the published numbers will be produced. Found a false positive? The [issue form](https://github.com/saeedbashir/mobile-pr-reviewer/issues/new?template=false-positive.yml) turns it into a test case.

```bash
npm ci
npm test                         # 230 tests, no key, no model calls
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
