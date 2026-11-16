# mobile-pr-reviewer

Reviews React Native and Swift pull requests for four mobile bug classes that linters miss, and publishes how accurate it is.

> **Status, 16 November 2026:** the pipeline, the evaluation harness and the GitHub Action are built and tested: 129 keyless tests, development runs, and real-code runs. **There are no published accuracy numbers yet.** The frozen test set is written by a person and has not been run. The numbers below are development and first-round real-code numbers, labelled as such.

## What it will report

Two results side by side, because neither is credible alone:

- **Controlled set:** recall per rule, and the false-positive rate on look-alike code, on a frozen hand-written test set.
- **Real pull requests:** precision per rule on pull requests from public apps, hand-labelled, plus recall on bugs injected into that real code.

## Rules (provisional)

| Rule | Bug class | Scope |
|---|---|---|
| SW-RETAIN-CYCLE | Retain cycle through a strongly captured `self` | Swift |
| IAP-TXN-LIFECYCLE | Purchase transaction finished at the wrong time or never | Swift, React Native |
| ~~IAP-UNVERIFIED-UNLOCK~~ | Deferred from version 1: the cross-file pass it needs is not built (plan, cut line 2) | |
| RN-EFFECT-CLEANUP | Listener, subscription or timer in an effect with no cleanup | React Native |
| RN-ASYNC-RACE | Stale async response can overwrite a newer one | React Native |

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
| GitHub Action: posting, deduplication, re-review on push, earlier findings no longer detected, neutral checks | Bundled (`dist/`): only the pinned Claude Code CLI is installed at run time. Tested against a fake GitHub and a temporary git repository; **not yet run on a live repository**. Rules are off by default (plan section 2); the default configuration is B1, the development-set recommendation |
| Linter baseline | Run on the development cases: SwiftLint and ESLint caught 2 of 40 positives, both incidentally ([results](results/dev/linter-baseline.md)) |
| Development cases | 90, AI-assisted, for four rules |
| Test cases | Not written. They are written by a person, in a private repository, and frozen before the one run |
| Rule provenance notes | Not written. They are the author's own production experience |

## Development numbers (not results)

These come from AI-assisted development cases that the rules were tuned on. Every run, including the superseded ones, is in [results/dev](results/dev/README.md). Each rule has 10 positives and 10 look-alikes, run 3 times. The rows give recall, then the look-alike false-positive rate.

| Rule | B0 (names only) | B1 | C1 | B1V | C2 | C3 |
|---|---|---|---|---|---|---|
| SW-RETAIN-CYCLE | 100%, 3% | 100%, 0% | 100%, 0% | 100%, 0% | 100%, 0% | 100%, 0% |
| IAP-TXN-LIFECYCLE | 100%, 0% | 100%, 0% | 100%, 0% | 100%, 0% | 100%, 0% | 100%, 0% |
| RN-EFFECT-CLEANUP | 100%, 20% | 100%, 0% | – | – | – | 100%, 0% |
| RN-ASYNC-RACE | 100%, 0% | 100%, 0% | – | – | – | 100%, 0% |

**What these numbers show.** A model with only the rule names already finds every planted bug, so these cases are too easy to separate the configurations; the [audit](results/dev/audit-1.md) says so. What the written criteria do show is the removal of B0's false positives on look-alikes.

## Real code, first round

On 107 commits from five private apps (950 files, some commits truncated), C3 posted 2 findings, and neither was a bug the reviewed commit introduced:

- **The true one** was an old retain cycle in a construct the commit touched.
- **The other** was arguable, and led to a rule refinement.

It found 24 of 24 bugs injected into real files, with no other findings in them. Those injections are blatant: B0, which has no criteria, found all 12 Swift ones too (it was not run on the React Native ones). The [summary](results/realworld-summary.md) has the details and the caveats: one AI labeller, a tuning window, and very low yield.

## Public code, tuning window

Of 63 public pull requests merged before 1 May 2026 (Open edX iOS and Bluesky), 59 were reviewed by at least one of B1 and C3, and between them they posted one distinct finding. It is a true retain cycle in Open edX, labelled by one AI reviewer, and there were no false positives. See [eval/realworld/tune-window-1.md](eval/realworld/tune-window-1.md). These commits are the tuning window; the published precision will come from a later window, labelled by two people.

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
- **Real-world yield is very low**, so no rule yet has the evidence to be switched on by default.

## How it was built

Built with Claude Code. The decision records are where the author's own judgement is argued. See the [build log](docs/build-log.md).

## Licence

MIT.
