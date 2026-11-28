# mobile-pr-reviewer

Reviews React Native and Swift pull requests for mobile bug classes that linters miss, and publishes how accurate it is.

> **Status, 19 November 2026:** the pipeline, the evaluation harness and the GitHub Action are built and tested: 147 keyless tests, development runs, and two rounds of real-code runs. **There are no published accuracy numbers yet.** The frozen test set is written by a person and has not been run. The numbers below are development and tuning-window numbers, labelled as such.

## What it will report

Two results side by side, because neither is credible alone:

- **Controlled set:** recall per rule, and the false-positive rate on look-alike code, on a frozen hand-written test set.
- **Real pull requests:** precision per rule on pull requests from public apps, hand-labelled, plus recall on bugs injected into that real code.

## Rules (provisional)

Version 1, which the Action accepts. All are off until a workflow names them.

| Rule | Bug class | Scope |
|---|---|---|
| SW-RETAIN-CYCLE | Retain cycle through a strongly captured `self` | Swift |
| IAP-TXN-LIFECYCLE | Purchase transaction finished at the wrong time or never | Swift, React Native |
| RN-EFFECT-CLEANUP | Listener, subscription or timer in an effect with no cleanup | React Native |
| RN-ASYNC-RACE | Stale async response can overwrite a newer one | React Native |

In development: rule files and development cases exist, and the harness runs them, but the Action refuses them until each has a frozen test set and labelled real-code findings. They were chosen by a [research pass](docs/build-log.md) for how often their code changes in pull requests, documented cost, and no default linter covering them.

| Rule | Bug class | Scope |
|---|---|---|
| SW-MAIN-THREAD | UI state changed off the main thread, or blocking work on it | Swift |
| SW-TASK-LIFETIME | Stored task loops forever while holding `self` | Swift |
| SW-SWIFTUI-OWNERSHIP | SwiftUI view owns or creates its model the wrong way | Swift |
| ERR-SWALLOWED | Error silently dropped on a write, purchase or auth path | Swift, React Native |
| RN-SECRET-STORAGE | Secret or token stored or shipped where it can be read | React Native |

Deferred: IAP-UNVERIFIED-UNLOCK needs the cross-file pass, which is not built (plan, cut line 2).

## Try it

Add [docs/examples/workflow.yml](docs/examples/workflow.yml) to the repository you want reviewed, as `.github/workflows/mobile-pr-reviewer.yml`, and add an `ANTHROPIC_API_KEY` secret. The core of it:

```yaml
- uses: actions/checkout@v6
  with:
    fetch-depth: 0
- uses: saeedbashir/mobile-pr-reviewer@v0.1.0
  with:
    rules: SW-RETAIN-CYCLE,RN-EFFECT-CLEANUP
  env:
    ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
```

Every rule is off until you list it. The check is never red, so it cannot block a merge. Fork and Dependabot pull requests are skipped, because they get no secrets. Inputs and their defaults are in [action.yml](action.yml).

## How it works

```mermaid
flowchart LR
  A[Intake: changed files and lines] --> B[Review: one call, or one per file: model]
  B --> D[Grounding, one retry: code]
  D --> E[Change filter: code]
  E --> F[Severity, suppression, deduplication: code]
  F --> G[Verification, in B1V and C3: model]
  G --> H[Post, summary, neutral check: code]
```

The cross-file integration pass is not built (plan, cut line 2).

The model is used only for judgement. Routing, grounding, filtering, deduplication and posting are plain code with unit tests.

Each model call runs the Claude Code CLI headless, set up as follows:

- no tools, no MCP servers, and a replaced system prompt;
- an empty working folder and an allowlisted environment;
- a check that the credential the CLI actually used matches the chosen mode.

See [ADR 2](docs/adr/0002-auth-modes-and-isolation.md) for the measurements behind that.

## Where things stand

| Part | State |
|---|---|
| CLI wrapper, grounding, change filter | Built and tested |
| Configurations B0, B1, C1 (single call), B1V (with verifier), C2 (per file), C3 (per file with verifier) | Built and tested |
| Evaluation harness, scorer, decision rule | Built and tested |
| GitHub Action: posting, deduplication, grouping of repeated findings, re-review on push, earlier findings no longer detected, neutral checks | Bundled (`dist/`): only the pinned Claude Code CLI is installed at run time. Tested against a fake GitHub and a temporary git repository; **not yet run on a live repository**. Rules are off by default (plan section 2); the default configuration is B1, the development-set recommendation |
| Linter baseline | Run on the development cases: SwiftLint and ESLint caught 2 of 40 positives, both incidentally ([results](results/dev/linter-baseline.md)) |
| Development cases | 200, AI-assisted, for nine rules |
| Test cases | Not written. They are written by a person, in a private repository, and frozen before the one run |
| Rule provenance notes | Not written. They are the author's own production experience |
| Independent reviews | Six rounds by separate agents; every confirmed finding fixed |

## Development numbers (not results)

These come from AI-assisted development cases that the rules were tuned on. Every run, including the superseded ones, is in [results/dev](results/dev/README.md). The latest runs put all nine rules in one prompt, on 200 cases, each run 3 times. The rows give recall, then the look-alike false-positive rate.

| Rule | B1 | C3 |
|---|---|---|
| SW-RETAIN-CYCLE | 100%, 0% | 98%, 0% |
| IAP-TXN-LIFECYCLE | 100%, 0% | 100%, 0% |
| RN-EFFECT-CLEANUP | 100%, 0% | 100%, 0% |
| RN-ASYNC-RACE | 100%, 0% | 100%, 0% |
| SW-MAIN-THREAD | 100%, 0% | 89%, 0% |
| SW-TASK-LIFETIME | 100%, 0% | 100%, 0% |
| SW-SWIFTUI-OWNERSHIP | 100%, 0% | 76%, 0% |
| ERR-SWALLOWED | 100%, 0% | 100%, 0% |
| RN-SECRET-STORAGE | 100%, 0% | 100%, 0% |

**What these numbers show.** The cases are easy: a model given only the rule names (B0) already finds 89 to 100% of them. What the written criteria do show is precision on look-alikes, and what correcting the rules did: with their earlier text, the version 1 rules missed 9 of the 11 bug shapes the research added. C3 reviews one file at a time, so it misses bugs whose evidence is in a second file; B1 does not, and costs about half as much.

## Real code, tuning windows

**Private apps, round 2** ([summary](results/realworld-summary.md)). On 119 commits from four private apps, B1 with eight rules posted 27 distinct findings. One AI labeller judged 23 true, 4 plausible and none false. Round 1, with the four version 1 rules under C3, posted 2 findings in 107 commits. The rounds changed rules and configuration at once, but most of the gain is one rule: ERR-SWALLOWED found 19, mostly unchecked `try?` on database saves.

**Public code** ([tune-window-2](eval/realworld/tune-window-2.md)). On 63 public pull requests merged before 1 May 2026 (Open edX iOS and Bluesky), B1 with eight rules posted 5 findings: 1 true, 3 plausible, 1 false. Version 1 alone had found 1. The false one, and two plausible ones, led to changes in SW-SWIFTUI-OWNERSHIP.

**Injected bugs.** It found 24 of 24 bugs injected into real files with the version 1 rules. Those injections are blatant: B0 found all 12 Swift ones too.

All of these are tuning windows: the rules were changed after seeing them, so they cannot be the published numbers. Those come from a later window, labelled by two people.

## Prior art

- **Anthropic's managed Code Review** already posts verified findings and takes instructions from a `REVIEW.md`.
- **The official Claude Code GitHub Action** is the simpler route for a team that wants AI review.

This project is not a replacement for either. What it adds is a mobile rule pack written from production experience, an open evaluation set, and accuracy published per rule. Other tools are cited here only after they have been opened and checked.

## Reproduce

```bash
npm ci
npm test                         # no key, no model calls
MPR_AUTH_MODE=subscription npm run probe:contract    # the CLI contract, a few cents of usage
MPR_AUTH_MODE=subscription npm run eval:run -- --config B0 --set dev --rules SW-RETAIN-CYCLE
npm run eval:score -- results/runs/<run-id>
```

`MPR_AUTH_MODE` is required and never guessed:

- `api-key` uses `ANTHROPIC_API_KEY`. It is the default for teams and the mode published numbers come from.
- `subscription` uses your own Claude login. It is a personal convenience.

## Limitations

To be filled in with sample sizes and intervals once there are results. Known now:

- Fork and Dependabot pull requests get no secrets, so they are not reviewed.
- CLI 2.1.259 does not know the price of `claude-sonnet-5-5`. Cost is computed from token counts and published prices (`src/cost.ts`), and the CLI's own estimate is reported alongside it.
- The CLI's `--max-budget-usd` marks a call over budget only after the model has done the work.
- **Spend limits in the Action:** a token budget per review (`max_run_tokens`, 1 million by default, input and output), checked before each call, plus a timeout per call. When the budget runs out, the review is marked partial and the check is neutral.
- **Spend limit in the evaluation harness:** `--max-run-tokens`, 2 million by default.
- **Overshoot:** both are checked before a call starts, so one review can overshoot by the calls already running.
- **Yield differs widely by codebase.** 27 findings in 119 private commits, but 5 in 63 public pull requests and none in Bluesky's 30. Rules stay off by default; teams switch on what fits their code.
- **Repeated findings are grouped:** a rule that fires `group_threshold` times or more in one run (3 by default) gets one comment listing the rest. When a later push touches any file a grouped comment covers, all its files are reviewed again, so the comment is judged on every finding it stands for.
- **Files skipped as tests or generated:** folders named `tests`, `__tests__`, `e2e` or ending in `Tests`, Swift files ending in `Tests.swift` or `Mock.swift`, and any `build/` folder in any letter case (almost always Xcode or Gradle output). A hand-written `Build/` source folder would be skipped and listed under "Not reviewed".
- **RN-SECRET-STORAGE is not ready to graduate.** It trusts code comments such as `// restricted` (text in the reviewed code should not excuse a finding), counts any MMKV `encryptionKey` as secure even a hard-coded one, and may flag non-credentials by name (push tokens, `nextPageToken`). It needs rewriting to judge keys by their shape (`pk_` against `sk_`) before it gets a test set.

## How it was built

Built with Claude Code. The decision records are where the author's own judgement is argued. See the [build log](docs/build-log.md).

## Licence

MIT.
