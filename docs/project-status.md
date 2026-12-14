# Project status

Detail moved out of the README. Last updated 14 December 2026, for v0.2.1.

## What is built

| Part | State |
|---|---|
| CLI wrapper, grounding, change filter | Built and tested |
| Configurations B0, B1, C1, B1V, C2, C3 (see below) | Built and tested |
| Evaluation harness, scorer, decision rule | Built and tested |
| GitHub Action: posting, deduplication, grouping of repeated findings, re-review on push, findings no longer detected, neutral checks | Bundled in `dist/`; only the pinned Claude Code CLI is installed at run time. Tested against a fake GitHub and a temporary git repository, and run on the [demo repository](https://github.com/saeedbashir/mobile-pr-reviewer-demo) |
| Linter baseline | SwiftLint and ESLint caught 2 of 40 positives in the development cases, both incidentally ([results](../results/dev/linter-baseline.md)) |
| Development cases | 224, AI-assisted, for nine rules. Some were written for the version 2 rule changes, which were taken out, so the current rules are expected to get some of them wrong |
| Test cases | Not collected. Real bug fixes from public projects replace hand-written cases, starting with version 2 ([ADR 11](adr/0011-bug-fix-test-set.md), [protocol](bug-fix-test-protocol.md)). Version 1 will not get a test-set run |
| Rule provenance | Each rule file states why the bug matters, the official sources it rests on (quotes checked against the page) and its known gaps |
| Independent reviews | Seven rounds by separate agents; every confirmed finding fixed |
| Cross-file pass | Not built. IAP-UNVERIFIED-UNLOCK waits for it ([ADR 9](adr/0009-cross-file-rule-deferred.md)) |

## Configurations

| Name | What it does |
|---|---|
| B0 | Rule names only, no written criteria. The baseline |
| B1 | One call per pull request with the rule criteria. **The Action's default** |
| C1 | B1 plus few-shot examples |
| B1V | B1, then a second call that verifies each finding |
| C2 | C1 split into one call per file |
| C3 | C2, then the verifier |

## Development numbers (not results)

These are for the version 1 rules, before the version 2 cases were added. AI-assisted development cases that the rules were tuned on; all nine rules in one prompt, 200 cases, each run 3 times. Recall, then the look-alike false-positive rate. Every run, including superseded ones, is in [results/dev](../results/dev/README.md).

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

**What these numbers show.** The cases are easy: B0, with only the rule names, already finds 89 to 100% of them. What the written criteria show is precision on look-alikes, and what correcting the rules did: with their earlier text, the version 1 rules missed 9 of the 11 bug shapes the research added. C3 reviews one file at a time, so it misses bugs whose evidence is in a second file; B1 does not, and costs about half as much.

## Real code, new projects

Three checks, each on 100 pull requests from five open-source apps not used before, chosen by a fixed procedure, with the plan, list and bar published before the first review. Labels are Claude's, not a person's.

| Check | Rules | Findings | True | Plausible | False |
|---|---|---|---|---|---|
| [New-project check](new-project-check.md#result) (v0.2.0) | 4 shipped | 1 | 0 | 0 | 1 |
| [Rule check for v0.3.0](rule-check-v030.md#result-13-december-2026) | all 9 | 6, all ERR-SWALLOWED | 2 | 4 | 0 |
| [ERR-SWALLOWED version 2](rule-check-err-swallowed-v2.md#result-14-december-2026) | 4 shipped + ERR-SWALLOWED | 6 shipped, 2 ERR-SWALLOWED | 1 shipped, 0 ERR-SWALLOWED | 5 shipped, 1 ERR-SWALLOWED | 0 shipped, 1 ERR-SWALLOWED |

No rule in development met its bar to ship. On pull requests the rules had never seen, the four shipped rules found 7 candidates in 300 pull requests, 1 of them true.

## Real code, held-out window

[Full write-up](../eval/realworld/heldout-1.md). 296 public pull requests from six codebases, B1 with eight rules, frozen at `v1-rules-frozen`. 15 distinct findings: 3 true, 1 plausible, 11 false. **None of the shipped rules' 8 findings was confirmed true.**

| Rule | True | Plausible | False |
|---|---|---|---|
| SW-RETAIN-CYCLE (shipped) | 0 | 0 | 6 |
| RN-ASYNC-RACE (shipped) | 0 | 1 | 1 |
| ERR-SWALLOWED (not shipped) | 3 | 0 | 4 |

An AI reviewer labelled the findings, then the owner corrected and reviewed the labels after seeing the results. They are not independent human labels. The main fix for version 2 is to exclude objects that live as long as the app from SW-RETAIN-CYCLE. Version 2 changes were tried and taken out again before any release, so the shipped rules are still version 1's and this window is now tuning data ([ADR 11](adr/0011-bug-fix-test-set.md)).

## Real code, tuning windows

- **Private apps, round 2** ([summary](../results/realworld-summary.md)): 119 commits from four private apps, B1 with eight rules, 27 distinct findings. One AI labeller judged 23 true, 4 plausible, none false. Round 1 (four rules, C3) posted 2 in 107 commits. Most of the gain is ERR-SWALLOWED (19 findings, mostly unchecked `try?` on database saves).
- **Public code** ([tune-window-2](../eval/realworld/tune-window-2.md)): 63 public pull requests merged before 1 May 2026 (Open edX iOS and Bluesky), 5 findings: 1 true, 3 plausible, 1 false. The false one and two plausible ones led to changes in SW-SWIFTUI-OWNERSHIP.
- **Injected bugs:** 24 of 24 found in real files with the version 1 rules. Those injections are blatant: B0 found all 12 Swift ones too.

The rules were changed after seeing these windows, so they cannot be the published accuracy numbers. The held-out window above used frozen rules, but it did not have the two human labellers originally planned. Version 2's recall will come from real bug fixes, and its precision from new pull requests.

## Maintainer notes

- CLI 2.1.259 did not know the price of `claude-sonnet-5-5`; 2.1.341 does. Cost is still computed from token counts and published prices (`src/cost.ts`), and the CLI's own estimate is reported alongside it.
- The CLI's `--max-budget-usd` marks a call over budget only after the model has done the work, so `max_run_tokens` is the real limit. The evaluation harness has its own, `--max-run-tokens` (2 million by default).
- Both limits are checked before a call starts, so one review can overshoot by the calls already running.
- **RN-SECRET-STORAGE is not ready.** It trusts code comments such as `// restricted`, counts any MMKV `encryptionKey` as secure even a hard-coded one, and may flag non-credentials by name (push tokens, `nextPageToken`). It needs rewriting to judge keys by their shape (`pk_` against `sk_`) before it gets a test set.
