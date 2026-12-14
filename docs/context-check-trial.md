# Context check: first trial

14 December 2026. The design is in [ADR 12](adr/0012-context-check.md). **The labels are Claude's, not a person's**, except the held-out ones, which the owner reviewed.

## What was tried

Each finding was checked twice, from the same pull request and the same commit, with the same model, `claude-sonnet-5-5`:
- **the plain check**, which is B1V's verifier and sees only the changed file;
- **the context check**, which also sees excerpts from other files that code chose: definitions of what the flagged lines call, and places that use the type or component the finding sits in. It saw 3.8 excerpts per finding on average, and none for 4 of the 41.

**The findings:** all 41 findings from public projects that already had labels. They come from the held-out window, the public tuning window, the new-project check and the two rule checks. 13 are true, 14 plausible and 14 false.

- **These are tuning data.** The labels were read while the rules were changed and again while this check was designed. The result is an indication, not a measurement.
- **Rule texts:** the current ones. ERR-SWALLOWED is at version 2.
- **The script:** [scripts/contexttrial.ts](../scripts/contexttrial.ts).
- **Cost:** 3.76 USD at API prices, for 82 calls.

## Result

A good check keeps true findings and drops false ones.

| Rule | Label | Findings | Kept by the plain check | Kept by the context check |
|---|---|---|---|---|
| SW-RETAIN-CYCLE | true | 7 | 4 | **7** |
| | plausible | 2 | 2 | 2 |
| | false | 6 | 0 | 1 |
| RN-ASYNC-RACE | true | 1 | 1 | 1 |
| | plausible | 7 | 7 | 7 |
| | false | 3 | 3 | 2 |
| ERR-SWALLOWED | true | 5 | 2 | 2 |
| | plausible | 5 | 1 | 1 |
| | false | 5 | 3 | **4** |
| **All** | true | 13 | 7 | 10 |
| | plausible | 14 | 10 | 10 |
| | false | 14 | 6 | 7 |

**What it shows:**

- **SW-RETAIN-CYCLE: the context helped.** The context check kept all 7 true leaks and dropped 5 of the 6 false ones. The plain check dropped 3 of the true leaks: with only the changed file, it could not tell who keeps the object alive. This is the strongest signal in the trial. But it rests on 13 tuning findings, and on new pull requests this rule fired only twice in 300.
- **ERR-SWALLOWED: it did not help, which was the main aim.** The context check kept 4 of the 5 false findings and 2 of the 5 true ones.
  - The excerpts did settle facts, often correctly. One showed that a command bus records failed sends; another, that a store updates only after the server agrees.
  - The context check also confirmed findings that the labels call false: three `try?` saves in one Wikipedia pull request, where the excerpts showed that `saveSettings` can throw. It dropped true ones where the screen "only stays unchanged" after a failure, a case the version 2 rule tells it not to report.
  - The disagreement is about what counts as a swallowed error, not about missing code, so more context does not fix it.
- **RN-ASYNC-RACE: almost no change.** Both checks kept nearly everything.

## Decision

**The fresh check on 100 new pull requests is not run.** The plan said to stop here if the context check could not separate true findings from false ones. For ERR-SWALLOWED, the rule it was built for, it could not. Its one clear gain, retain cycles, cannot be measured on new pull requests, because that rule finds almost nothing there.

**B1X stays an evaluation configuration.** The Action refuses `config: B1X`, because it would send other files of the repository, which the README does not say. The code, its tests and this trial stay in the repository. A retain-cycle test from real bug fixes ([protocol](bug-fix-test-protocol.md)) could measure the gain properly later.
