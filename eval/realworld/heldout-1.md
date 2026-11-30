# Held-out window 1: six public codebases

30 November 2026. The rules were frozen at the signed tag `v1-rules-frozen` before this run and have not changed since. The run was made on 29 November 2026.

**Result: none of the 8 findings from the shipped rules was confirmed true.** One is plausible and 7 are false. Across all eight rules there were 15 distinct findings: 3 true, 1 plausible and 11 false.

## Setup

- **Pull requests:** up to 50 per repository, merged before 29 November 2026, reviewed at their merged heads.
- **Configuration:** B1, `claude-sonnet-5-5`, effort medium, subscription mode.
- **Rules:** the four shipped rules, plus SW-MAIN-THREAD, SW-TASK-LIFETIME, SW-SWIFTUI-OWNERSHIP and ERR-SWALLOWED, which the Action does not run.
- **Coverage:** 300 pull requests considered, 296 reviewed, 0 failed, and 4 skipped because they had no reviewable source files. 30 were cut off at 40 files or 300,000 characters, so they were reviewed only in part.

## Findings by codebase

16 findings were reported. One appeared in two pull requests, which leaves 15 distinct findings (same rule, file and quoted evidence).

| Repository | Reviewed | Distinct findings | True | Plausible | False |
|---|---|---|---|---|---|
| wikimedia/wikipedia-ios | 49 | 6 | 3 | 0 | 3 |
| kickstarter/ios-oss | 50 | 4 | 0 | 0 | 4 |
| mozilla-mobile/firefox-ios | 49 | 2 | 0 | 0 | 2 |
| RocketChat/Rocket.Chat.ReactNative | 50 | 3 | 0 | 1 | 2 |
| mattermost/mattermost-mobile | 50 | 0 | 0 | 0 | 0 |
| Expensify/App | 48 | 0 | 0 | 0 | 0 |
| **Total** | **296** | **15** | **3** | **1** | **11** |

## Precision by rule

| Rule | True | Plausible | False | True / (true + false) | 95% interval (Wilson) | Counting plausible as false |
|---|---|---|---|---|---|---|
| SW-RETAIN-CYCLE (shipped) | 0 | 0 | 6 | 0% | 0% to 39% | 0% |
| RN-ASYNC-RACE (shipped) | 0 | 1 | 1 | 0% | 0% to 79% | 0% |
| ERR-SWALLOWED (not shipped) | 3 | 0 | 4 | 43% | 16% to 75% | 43% |

The other five rules, including the shipped IAP-TXN-LIFECYCLE and RN-EFFECT-CLEANUP, reported nothing, so this window says nothing about their precision. Missed bugs were not counted, so there is no recall figure.

The intervals treat findings as independent, but they are not. Several come from the same pull request, and all three true findings come from one Wikipedia feature. The real uncertainty is larger than the intervals show.

## How the findings were labelled

**These are not independent human labels.** An AI reviewer (Claude Opus 5.5) labelled all 15 findings. The owner then corrected those labels in two rounds and reviewed the final set. Nobody was blinded, there was no independent second labeller, and the corrections were made after the results were known. The checks relied on reading source code; none of the apps was run.

A true label needs a realistic defect at that place **and** a match with the rule. A plausible label depends on conditions the diff does not show. Otherwise the label is false. A real bug outside the rule is therefore false, and so is code that matches the rule's wording but has no realistic failure.

| Rule | First labels (true / plausible / false) | After round 1 | Final |
|---|---|---|---|
| SW-RETAIN-CYCLE | 1 / 0 / 5 | 0 / 0 / 6 | 0 / 0 / 6 |
| RN-ASYNC-RACE | 0 / 1 / 1 | 0 / 1 / 1 | 0 / 1 / 1 |
| ERR-SWALLOWED | 7 / 0 / 0 | 3 / 3 / 1 | 3 / 0 / 4 |

- **Round 1** changed the Kickstarter binding and the Rocket.Chat cache clearing from true to false, and three Wikipedia settings saves from true to plausible.
- **Round 2** changed those three saves from plausible to false, after a source search found no realistic way for them to fail in the app.

The choice of standard matters. On the rule's wording alone, the three AppDelegate observers match clause 8 and the three settings saves match ERR-SWALLOWED clause 1. Several other labels would also need another look. That reading was not used because it would count harmless code as defects.

[heldout-labels.json](heldout-labels.json) has every label and the reason for it. `at` is when the AI first labelled the entry, `revised_at` is its latest change, `reviewed_at` is when the owner's review of all the final labels was recorded, and `original` is the first label and note. The intermediate plausible labels are recorded only here and in that file's top-level note.

## What went wrong

- **Objects that live as long as the app (5 false).** SW-RETAIN-CYCLE flagged three Kickstarter AppDelegate observers and two closures in Firefox's global middleware. Those objects are meant to live as long as the app, and the rule has no exception for them.
- **A real leak outside the rule (1 false).** In Kickstarter's video feed, a binding holds the view controller strongly, and a cell defined in another file stores it. The rule excludes storage that the file itself does not show.
- **No realistic failure (4 false).** ERR-SWALLOWED flagged three Wikipedia settings saves and Rocket.Chat's cache clearing.
- **A local read treated as a race (1 false).** RN-ASYNC-RACE flagged a Rocket.Chat database read. With JSI, it finishes before a later cancel is handled. The rule does not say whether "request" includes local reads.

## Next

> **Update, 30 November 2026:** this section describes the plan when these results were published. [ADR 11](../../docs/adr/0011-bug-fix-test-set.md) replaced it: version 1 will not get a test-set run, and this window becomes tuning data for version 2.

These are candidates for version 2. The rules stay frozen until the test-set run is published:

- Exclude objects that live as long as the app from SW-RETAIN-CYCLE, including clause 8.
- Decide whether SW-RETAIN-CYCLE should use evidence from another changed file.
- Say whether "request" in RN-ASYNC-RACE includes local reads.
- Require a realistic failure in ERR-SWALLOWED before it ships.

If these results are used to change the rules, this window becomes a tuning window. Version 2 will then need a new held-out window.
