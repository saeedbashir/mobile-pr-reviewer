# mobile-pr-reviewer

Reviews React Native and Swift pull requests for five mobile bug classes that linters miss, and publishes how accurate it is.

> **Status: milestone 1 in progress. There are no results yet.** The harness, scorer and CLI wrapper are built and tested. The rules and evaluation cases are written next, in the order the plan sets: cases first, frozen, then rules. Nothing below is a claim about accuracy.

## What it will report

Two results side by side, because neither is credible alone:

- **Controlled set:** recall per rule, and the false-positive rate on look-alike code, on a frozen hand-written test set.
- **Real pull requests:** precision per rule on pull requests from public apps, hand-labelled, plus recall on bugs injected into that real code.

## Rules (provisional)

| Rule | Bug class | Scope |
|---|---|---|
| SW-RETAIN-CYCLE | Retain cycle through a strongly captured `self` | Swift |
| IAP-TXN-LIFECYCLE | Purchase transaction finished at the wrong time or never | Swift, React Native |
| IAP-UNVERIFIED-UNLOCK | Paid feature unlocked without a verified entitlement | Swift, React Native |
| RN-EFFECT-CLEANUP | Listener, subscription or timer in an effect with no cleanup | React Native |
| RN-ASYNC-RACE | Stale async response can overwrite a newer one | React Native |

## How it works

```mermaid
flowchart LR
  A[Intake: changed files and lines] --> B[Per-file pass: model]
  A --> C[Integration pass: model]
  B --> D[Grounding: code]
  C --> D
  D --> E[Change filter: code]
  E --> F[Deduplication: code]
  F --> G[Verification: model]
  G --> H[Post: code]
```

The model is used only for judgement. Routing, grounding, filtering, deduplication and posting are plain code with unit tests.

Each model call runs the Claude Code CLI headless, set up as follows:

- no tools, no MCP servers, and a replaced system prompt;
- an empty working folder and an allowlisted environment;
- a check that the credential the CLI actually used matches the chosen mode.

See [ADR 2](docs/adr/0002-auth-modes-and-isolation.md) for the measurements behind that.

Built so far:

- [x] CLI wrapper with explicit API-key and subscription modes
- [x] Grounding
- [x] Change filter
- [x] Evaluation harness
- [x] Scorer and decision rule
- [ ] Rules and cases
- [ ] Per-file pass
- [ ] Integration pass
- [ ] Verification
- [ ] GitHub Action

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
- Spend is limited by a process timeout and by a per-run token cap: input plus output, 2 million by default. The cap can overshoot by up to the number of calls running at once.

## How it was built

Built with Claude Code. The decision records are where the author's own judgement is argued. See the [build log](docs/build-log.md).

## Licence

MIT.
