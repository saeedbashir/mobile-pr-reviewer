# Tuning window 3: version 2 on older pull requests

30 November 2026. The version 2 rules (at `45a5630`, not frozen) were run on public pull requests that had not been reviewed before. **These are tuning results, not accuracy figures.** They come from repositories that the final tests leave out. The labels were made by an AI reviewer that also helped write the rules, and the owner has not reviewed them. Problems found here may change the rules.

## Setup

- **Pull requests:** 50 from each of the six held-out repositories, all merged before the ones already reviewed there. A script checked for overlap before any model call and found none.
- **Configuration:** B1 with the four shipped rules, `claude-sonnet-5-5`, effort medium, subscription mode, at merged heads.
- **Coverage:** 300 considered, 290 reviewed, 0 failed, and 10 skipped because they had no reviewable source files. 36 were cut off at 40 files or 300,000 characters, so they were reviewed only in part. 42.77 USD at API prices, not counting the stopped run below.
- **One interruption:** a usage limit stopped 42 Kickstarter reviews. Those partial results were set aside, and all 50 Kickstarter pull requests were run again. No call in the final results hit a limit.

## Findings

12 findings were reported, 11 of them distinct (same rule, file and quoted evidence).

| Repository | Reviewed | Distinct | True | Plausible | False |
|---|---|---|---|---|---|
| wikimedia/wikipedia-ios | 49 | 3 | 3 | 0 | 0 |
| kickstarter/ios-oss | 49 | 4 | 4 | 0 | 0 |
| mozilla-mobile/firefox-ios | 44 | 0 | 0 | 0 | 0 |
| mattermost/mattermost-mobile | 50 | 1 | 0 | 0 | 1 |
| RocketChat/Rocket.Chat.ReactNative | 50 | 2 | 0 | 2 | 0 |
| Expensify/App | 48 | 1 | 0 | 1 | 0 |
| **Total** | **290** | **11** | **7** | **3** | **1** |

| Rule | True | Plausible | False |
|---|---|---|---|
| SW-RETAIN-CYCLE | 7 | 0 | 0 |
| RN-ASYNC-RACE | 0 | 3 | 1 |
| IAP-TXN-LIFECYCLE, RN-EFFECT-CLEANUP | 0 | 0 | 0 |

**The 7 true findings are only 3 separate bugs,** from two codebases:

- **Kickstarter's video feed (3 findings):** bindings hold the view controller strongly, and its cells keep them. #2882 **introduced** this bug. #2891 only changed code around it. The held-out finding in #2963 is the same kind of leak on the same screen.
- **Kickstarter's project page (1):** a signal observer holds the view model strongly. The pull request did not change that line.
- **Wikipedia's settings (3):** the view model keeps rows whose closures hold it strongly. They were there before. One of the three rows appears only in debug builds or developer mode.

So **one** of these findings was a bug that its own pull request added. The others were older bugs in code the pull requests touched, which the change filter allows (ADR 8). The labels come from reading source code. No app was run.

This does not show that version 2 is better than version 1. The whole window was run with version 2 only, and it covers different pull requests from the held-out window. On #2882, the version 1 rules also found the leak in all three runs.

## Problems found

**1. The version 2 wording probably made a false alarm more likely (RN-ASYNC-RACE).** In Mattermost #10125, a search checks its request id, then reads posts from WatermelonDB. The app sets `jsi: true`, so that read finishes before another search or clear can run. Its WatermelonDB has the same hash as Rocket.Chat's in #7903, and the app's patch shows no change to the read path.

| Rules | Reported on #10125 |
|---|---|
| Version 1 | 0 of 3 runs |
| Version 2 | 1 of 3 runs, and in the tuning run |

Version 2 added "any asynchronous call whose result can arrive late", with "an asynchronous database query" as an example. The sample is too small to be certain, but nothing else in that rule's "Report when" section changed. The development cases did not catch it, because none guards a network request and then reads from a database. This is the second WatermelonDB false alarm, after Rocket.Chat #7903, which version 1 reports too.

**2. An unstable false alarm (SW-RETAIN-CYCLE).** At `VideoFeedCell.swift:100` in #2882, the rule sometimes reports the content closure passed to `UIHostingConfiguration`. Apple declares that closure as non-escaping, and the event closures inside it use `[weak self]`. Version 1 reported it in 1 of 3 runs and version 2 in 2 of 3. The tuning run did not, so it is not in the tables above.

The comparisons in this section reviewed each pull request three times with each set of rules, choosing files with the Action's code.

## Labels

[tune-v2-labels.json](tune-v2-labels.json) has the reason for each label and the bug behind it.

## Update, 1 December 2026

The version 2 rules tested here were not released, and the rules are version 1's again. The fix for problem 1 did not work: the sentence it removed was not the cause. Problem 2's fix worked on #2882 (0 of 3), but version 2 as a whole was not good enough to keep. See the [results](../../results/dev/README.md).
