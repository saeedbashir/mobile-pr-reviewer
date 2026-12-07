# New-project check before v1.0.0

> **Approved by the owner, and published on 1 December 2026 (UTC)**, before any projects were searched for and before any reviews were run. There is no second labeller, so the results will say there was one.

> **Change on 2 December 2026 (UTC), approved by the owner:** projects are now found one group at a time. A second change that day counts a React Native pull request only if it changes the mobile app's own files. The rest of this page is unchanged, and neither change lowers the bar. See [Change on 2 December 2026](#change-on-2-december-2026) and [Second change on 2 December 2026](#second-change-on-2-december-2026). Group 1's projects are listed in [Group 1](#group-1). **On 7 December 2026 the check stopped after its first batch and restarted on new projects,** because the review code had to change: see [Restart on 7 December 2026](#restart-on-7-december-2026). The new group 1 is listed in [Group 1 after the restart](#group-1-after-the-restart). **A third change that day had Claude, not the owner, label the findings** ([its own page](new-project-check-labelling-change.md)). **The check ended on 7 December 2026 with the result "unclear":** see [Result](#result).

A small check of the candidate rules on projects that have never been used here. It helps decide whether the next release is v1.0.0. It does **not** measure accuracy: there will be too few findings for a percentage. The larger test in the [bug-fix test protocol](bug-fix-test-protocol.md), with its four-week wait, is still the plan for that, but it no longer has to come before v1.0.0.

## What changed, and what had been seen

- On 1 December 2026, the owner chose to keep both SW-RETAIN-CYCLE changes, after seeing [all their results](../results/dev/README.md). One of those results was a missed pass mark: in the Swift cases for the `UIHostingConfiguration` fix, one case was wrong once.
- The owner also decided that v1.0.0 does not have to wait for the four-week test. Claude had suggested a stricter bar for v1.0.0 in conversation, but it was never published: at least one rule that meets both accuracy targets, and four weeks without an urgent fix. **This plan's bar is lower, and the release notes must say so.**
- Nothing in this plan changes the bug-fix test protocol or its signed tag.

## 1. The candidate

- **Rules:** the rules in v0.1.3, with [`sw-retain-cycle.md`](../eval/candidate-rules/sw-retain-cycle.md) replaced. That adds the `UIHostingConfiguration` fix and the longer app-lifetime wording, and nothing else. The other three shipped rules are the same as in v0.1.3.
- **Hash of the four shipped rule files,** as the evaluation harness works it out: `4c978a73bcb73b58dc2dc3208e643836b6fa83b6a017a4977e97451ba09e9c26`. All three passes of the last development run used the same files.
- **Everything else:** B1 with the Action's defaults (`claude-sonnet-5-5`, effort medium, 40 files, 1,000,000 tokens per review), and the review code at the commit that publishes this plan. The model, CLI version and rules hash are recorded for every run.
- **Nothing changes during the check.** If the rules, prompt or review code change because of anything seen here, these pull requests become tuning data. The changed version then needs a new check on different projects.

## 2. Choosing the projects

The script and its tests are written before any search, using made-up data. Then the script is run once:

- It searches GitHub for Swift repositories and, separately, for TypeScript repositories. Each must be public, have **100 to 499 stars**, and be neither archived nor a fork. GitHub must also recognise an open-source licence approved by the Open Source Initiative.
- **Why 100 to 499 stars:** the bug-fix test uses projects with at least 500, so this leaves its projects unused. Smaller projects may be less typical of the apps teams work on.
- It must be an app, checked as in the bug-fix test: an Xcode application target for Swift, or a `package.json` that depends on `react-native` with an app configuration or an `ios/` or `android/` folder for TypeScript.
- It must have at least 20 eligible pull requests (section 3).
- **Left out:** every repository used so far, forks of them, any repository owned by the owner, and the owners and repositories in a private file kept outside this repository, such as employers and clients. Names from that file are never published.

Projects that pass these checks are sorted by the SHA-256 of `owner/name` in lower case, so nobody picks favourites. The first 6 Swift and first 4 React Native projects are used, with at most one project per GitHub owner. They are split into two groups of five, each with 3 Swift and 2 React Native projects, in that order. Swift gets more because the only changed rule is a Swift rule. **If there are not enough projects for both groups, the check does not start.** A project cannot be added by relaxing these rules.

Before any pull request's code is reviewed, the owner removes libraries, templates and sample apps from the list, giving a reason for each. The next project in order takes its place. The final list and the reasons are published.

The chosen projects will also be left out of the bug-fix test, even if they pass 500 stars by then. That protocol is frozen, so they go in its exclusion file, and this page lists them publicly.

## 3. Choosing the pull requests

- **Dates:** merged from 1 July 2026 to 30 November 2026, the day before this plan was published. Both dates are included and in UTC. Anthropic lists June 2026 as the model's training cutoff, with no day. This lowers the risk that the model saw them in training, but it does not rule it out.
- **Eligible:** the author is not a bot, and the pull request changes at least one file that the Action would review with the shipped rules.
- **Order:** by the SHA-256 of `owner/name#number`, with the name in lower case. The first 20 eligible pull requests in each project are used.
- The full list, with commit IDs, and its hash are published **before the first review**. No source code or author names are published. The script fetches code without checking it out or running it.

## 4. Running it

- **Batches of 20:** 4 pull requests from each of the group's 5 projects, reviewed one at a time. Each pull request is reviewed once, at its final head against its merge base. **The owner approves each batch first.**
- **Cost:** about 0.15 USD a pull request at API prices, so about 3 USD a batch and **15 USD for group 1**. Group 2 would be about another 15 USD.
- **Failures:** a usage limit, sign-in problem or failure to start Claude pauses the run, and that attempt is not counted. Service errors are retried up to twice. Pull requests that still fail are listed and do not count as clean.
- **Group 2 runs only if group 1 finishes with fewer than 5 distinct findings and no clear problem (section 6).** That depends on how many findings there are, not how many are right. If group 2 runs, the result uses both groups together. There is no group 3.

A distinct finding is the same rule, project, file and quoted code, ignoring spacing.

**How many findings to expect** is uncertain. This is a rough estimate from earlier rates. Findings often come in bunches, so the real chances may be lower:

| Earlier rate for the shipped rules | At least 5 findings in 100 pull requests | In 200 |
|---|---|---|
| Version 2 tuning window (11 in 290) | 33% | 87% |
| Version 1 held-out window (8 in 296) | 14% | 63% |
| The same, without the 5 false alarms the candidate is meant to stop | Under 1% | 6% |

So **the check may well end as "unclear"**, even with both groups.

## 5. Labelling

- After each batch, **the owner labels every new distinct finding before any AI label exists**. AI labels are never shown, and no AI model gives its view of a finding until the owner's label is saved. The owner sees the reviewer's own explanation and knows the tool made the finding, so the labels are not blind to that.
- **True:** a realistic defect at that place, which the candidate rule covers.
- **Plausible:** it depends on something the owner cannot establish from the pull request or the repository at that commit.
- **False:** anything else, including a real bug that the rule does not cover. The label's note says when it is a real bug.
- Labels are saved in order and never edited. A correction is a separate entry with a reason. The original result decides the outcome, and the corrected result is published next to it.
- There is one labeller, the owner. If someone else is found before the first finding is labelled, they label at least 20% of the findings, chosen by hash and without seeing the owner's labels, and the agreement is published.

## 6. Reading the result

**Clear problem:** after any batch, either

- two distinct false findings have the same cause, such as the same kind of safe code being reported. The owner writes down the cause of each false finding in its note before comparing them; or
- at least 3 more findings are false than true.

The check then stops, the findings so far are published, and there is no release with these rules. The check stops early only for this, never for a good result.

Otherwise, once the check is finished:

| Outcome | Conditions |
|---|---|
| **Meets the bar** | At least 95% of the planned reviews finished, there are at least 5 distinct findings, and **more findings are true than plausible and false together** |
| **Unclear** | Anything else, including no findings |

| Outcome | Release |
|---|---|
| Meets the bar | The owner may release **v1.0.0**, and may publish it on the Marketplace |
| Unclear | Not v1.0.0. The owner may release **v0.2.0**, still marked experimental, or wait |
| Clear problem | No release with these rules |

Every release still needs the full checks, a demo review of the exact commit, and the owner's approval of its notes. If v1.0.0 is released, its notes, the README and any Marketplace text must say:

- the number of pull requests and projects, and how many findings were true, plausible and false;
- "Tested on a small number of new pull requests. Accuracy has not been fully measured yet.";
- that the bar for v1.0.0 was set after the candidate's earlier results were seen, and is lower than the one Claude first suggested;
- that version 1's held-out result was poor: none of its 8 findings was confirmed true;
- that the tool supports human review and does not replace it. One review can miss a real bug.

## 7. Publishing

The results are published once, when the check ends or stops, good or bad. They include every finding, label and note, failed review and cost, with no source code. Any mistake found later is corrected in public, with both the original and corrected results.

## Known limits

- **It cannot show what the tool misses.** A pull request with no findings may still have bugs.
- Even five findings are too few for an accuracy percentage, and they may come from only one or two projects. For example, 3 true out of 5 could easily be luck.
- The labels are from one person, who built the tool.
- Public projects with 100 to 499 stars may not be like private or larger apps.
- It covers only the four shipped rules. Purchases and effect cleanup may have no findings at all. "Meets the bar" says nothing about a rule with no findings, and the release notes must name those rules.

## Change on 2 December 2026

**Why:** finding all 10 projects before the first review could take hours. The owner wanted to start sooner, and Claude suggested this change. The first search on GitHub was already running. At the time, no project had qualified, no list existed and nothing had been reviewed. See the [build log](build-log.md).

**What changes:**

- **Projects are found one group at a time.** The search takes projects in the same order, under the same rules, and stops once it has group 1: the first 3 Swift and the first 2 React Native projects. The owner removes libraries, templates and sample apps, as in section 2. Group 1's list, with its pull requests and its hash, is published before group 1's first review.
- **If group 2 is needed** (section 4), the search continues in the same order, using the same saved GitHub answers. One project per owner still applies across both groups. It must choose group 1's projects again, or it stops. Group 2's list is published before group 2's first review.
- **Not enough projects:** if group 1 cannot be filled, the check does not start. If group 2 is needed but cannot be filled, it does not run, and the result uses group 1 alone.
- **The owner may decide not to run group 2.** Group 2 is needed only when group 1 has fewer than 5 distinct findings, so the result would then be "unclear". It cannot be "meets the bar" with fewer than 5 findings.
- **Bug-fix test exclusions:** each group's projects are listed here, and added to the bug-fix test's exclusion file, when that group's list is published.

**Unchanged:** the projects and pull requests that qualify and their order, the batches, labelling, the conditions for group 2, the bar and the release rules.

**New limit:** if group 2 runs, the owner will have seen group 1's findings before deciding which of group 2's projects are real apps. Each removal still needs a published reason.

## Second change on 2 December 2026

**Why:** the search for group 1 found 5 projects. These are the files that the Action would review in their 20 pull requests:

- One React Native project had 161 of its 162 files outside its mobile app, mostly its API and website.
- The other had none in a React Native app. Its only app configuration was a test fixture.

Section 3 counts any `.ts` or `.tsx` file, so large projects that include an app mostly give web and server pull requests, which would not test the React Native rules. Claude suggested this change, and the owner approved it. Nothing had been reviewed or published.

**What changes:** for React Native projects, a pull request is eligible only if at least one file that the Action would review is inside a React Native app folder at the pull request's final commit. An app folder is one whose `package.json` depends on `react-native`, with an `app.json`, an `app.config` file, or an `ios/` or `android/` folder beside it. This is the test that section 2 uses for the project. Swift is unchanged.

**Unchanged:** the projects and their order, the pull requests' order, the review itself (the Action still reviews every file it would normally review), the batches, labelling, the bar and the release rules.

**The owner's review of group 1's first list:**

- [superwall/Superwall-iOS](https://github.com/superwall/Superwall-iOS) is removed because it is a library. It is a paywall SDK, and only its example apps passed the app check.
- [Clawdi-AI/clawdi](https://github.com/Clawdi-AI/clawdi) is removed because it is not a React Native app. Its only app configuration is a test fixture, and its pull requests changed no React Native code.
- [kmgcc/Muci](https://github.com/kmgcc/Muci) stays. It is a macOS app, not an iOS app, but it is a real app, and the plan does not require iOS.

The owner made these decisions on Claude's suggestion, after seeing each project's description and which folders its pull requests change. Nothing had been reviewed. The next projects in the order take their places.

## Group 1

> **Stopped after batch 1 on 7 December 2026.** These projects are not reviewed again. See [Restart on 7 December 2026](#restart-on-7-december-2026).

**Published before any of group 1's pull requests was reviewed.** The search ran at [`a523245`](https://github.com/saeedbashir/mobile-pr-reviewer/commit/a523245) under both changes above. The owner checked that each project is a real app, and kept all five.

| Project | Kind | Stars | Licence |
|---|---|---|---|
| [kmgcc/Muci](https://github.com/kmgcc/Muci) | Swift (macOS app) | 234 | AGPL-3.0 |
| [grapeot/opencode_ios_client](https://github.com/grapeot/opencode_ios_client) | Swift | 281 | MIT |
| [writingmate/aidictation](https://github.com/writingmate/aidictation) | Swift | 138 | MIT |
| [LanternOps/breeze](https://github.com/LanternOps/breeze) | React Native (`apps/mobile`) | 191 | AGPL-3.0 |
| [alvarolorentedev/opencode-mobile](https://github.com/alvarolorentedev/opencode-mobile) | React Native | 387 | Apache-2.0 |

- **The list,** with the 20 pull requests of each project and their commit IDs: [`eval/newcheck/stopped-1/list-group1.json`](../eval/newcheck/stopped-1/list-group1.json). Its hash, as the harness works it out, is `f9164d9c75419ab21092ec09603935daf7ea669cdeb6446aaaff31cd8f79b35f`.
- **What the reviews will cover:** in Breeze, 81 of the 136 files the Action would review are in the mobile app, and the rest are mostly its API and website. The Action reviews them all, as it normally would. In aidictation, about a third of the files are marketing-video code and helper scripts.
- **Bug-fix test:** these five projects are now in the bug-fix test's exclusion file. If group 2 is needed, its search ignores exclusion entries that are projects of a published group, so it can choose group 1 again.

## Restart on 7 December 2026

**Why:** batch 1 of group 1 ran on 4 December 2026, with the owner's approval. 18 of its 20 pull requests were reviewed, with no findings, for 3.54 USD. Two Muci pull requests failed: the files the Action chose were too long for the model, and the Claude CLI refused the prompt before any model call. In a real pull request the Action would have reviewed nothing. A count with no model calls showed that at least 7 more of Muci's pull requests would fail the same way. Section 6 needs at least 95% of the planned reviews to finish, so group 1 could no longer meet the bar.

**What the owner decided:** stop the check, fix the Action, and start again on new projects. Section 1 says that a change to the review code makes the pull requests seen so far tuning data, so the check cannot simply carry on. Claude suggested this, and the owner approved it.

**The fix** ([`9d61433`](https://github.com/saeedbashir/mobile-pr-reviewer/commit/9d61433)): one review reads at most 300,000 characters of code. Files that would take it over are left out, listed as not reviewed, and picked up on a later push. One live review of Muci #30 with the fix finished: it read 12 files and left 127 out, for 0.50 USD. That review is tuning data and is not counted.

**The stopped run's results:** [`eval/newcheck/stopped-1/batch-1.json`](../eval/newcheck/stopped-1/batch-1.json) lists each pull request, whether it was reviewed, why it failed, and its cost. It had no findings, so nothing was labelled. Its list and settings are in the same folder.

**What changes:**

- **The review code** is the code at the fix's commit or later, recorded when the new group 1 starts, as before. Nothing else in section 1 changes: the same candidate rules and hash, model, effort and limits.
- **The old group 1's five projects are left out,** as section 2 already requires for every repository used so far. They are in the bug-fix test's exclusion file.
- **Projects are found again,** in the same order and under the same rules, including both changes of 2 December 2026. The next projects in that order are chosen. The owner checks them as before, and the new group 1's list and hash are published before its first review.

**Unchanged:** the pull requests' dates and order, the batches, labelling, when group 2 runs, the bar and the release rules.

**Cost:** large pull requests cost more than the 0.15 USD a review that section 4 estimated. The live review above cost 0.50 USD. A batch may cost more than 3 USD, and the owner still approves each batch first.

**New limits:**

- The owner and Claude have seen how the old group 1's pull requests were reviewed, though there were no findings.
- A review of a very large pull request reads only part of it, so it can miss bugs in the files it leaves out.

## Group 1 after the restart

**Published before any of the new group 1's pull requests was reviewed.** The search ran at [`312130c`](https://github.com/saeedbashir/mobile-pr-reviewer/commit/312130c), with the old group 1 left out. The owner removed [apphud/ApphudSDK](https://github.com/apphud/ApphudSDK) because it is a library: a purchases SDK whose pull requests change almost only the library, and of which only the example app passed the app check. The reason is in `eval/newcheck/decisions.json`. The next Swift project in order took its place. The owner checked that each project below is a real app, and kept all five.

| Project | Kind | Stars | Licence |
|---|---|---|---|
| [openhab/openhab-ios](https://github.com/openhab/openhab-ios) | Swift (iOS app) | 211 | EPL-2.0 |
| [callebtc/sayit](https://github.com/callebtc/sayit) | Swift (macOS app) | 233 | MIT |
| [bilipp/Lume](https://github.com/bilipp/Lume) | Swift (Apple platforms) | 205 | AGPL-3.0 |
| [Kaos599/Maglev](https://github.com/Kaos599/Maglev) | React Native (Android app) | 415 | GPL-3.0 |
| [mrzmyr/pixy-mood-tracker-app](https://github.com/mrzmyr/pixy-mood-tracker-app) | React Native (Expo app) | 160 | MIT |

- **The list,** with the 20 pull requests of each project and their commit IDs: [`eval/newcheck/list-group1.json`](../eval/newcheck/list-group1.json). Its hash, as the harness works it out, is `5206aa27a78321672dfea08c6b066c7571c0827f7f8c7d0b059ac93758362ee4`.
- **What the reviews will cover:** with the size limit, 7 of Maglev's pull requests, 2 of Lume's and none of the others leave files out. All the React Native files are inside the app. About 19 of Pixy's 123 files are command-line scripts.
- **Bug-fix test:** these five projects are now in the bug-fix test's exclusion file too.

## Result

**The check ended on 7 December 2026. The result is "unclear"** (section 6): there was 1 distinct finding, and "meets the bar" needs at least 5. There was no clear problem. Group 2 was allowed, but the owner chose not to run it, as the first change of 2 December allows: with 1 finding in 100 pull requests, it was very unlikely to reach 5 findings with most of them true.

| | Group 1 after the restart |
|---|---|
| Pull requests planned | 100 (5 projects, 5 batches of 20) |
| Reviewed | 100, none failed |
| Distinct findings | 1 |
| Labels | 0 true, 0 plausible, 1 false |
| Cost | 17.30 USD at API prices, on the owner's subscription |

**The labels are Claude's, not a person's** ([dated change](new-project-check-labelling-change.md)). The finding was labelled by Claude Opus 5.5, and the reviewer is Claude Sonnet 5.5.

**The finding:** RN-ASYNC-RACE, clause 4, in [Kaos599/Maglev#20](https://github.com/Kaos599/Maglev/pull/20) (`app/(tabs)/feeds.tsx`, [line 108](https://github.com/Kaos599/Maglev/blob/4c3b55e247b0a7e1815a2affc7077405b33904d9/app/(tabs)/feeds.tsx#L108-L108)). The reviewer reported a feed refresh in `useFocusEffect` with no cancellation. **Labelled false:** every request there is for the same feed URL, and that line loads only feeds that have no state yet, so a late response cannot overwrite newer data for a different input. It is not a real bug that the rule misses. Clause 4 reports this shape whatever the input, so the rule may be too broad there.

**Everything is published:** [`eval/newcheck/results/group1.json`](../eval/newcheck/results/group1.json) has every review's status and cost and the finding with the reviewer's explanation. [`labels.jsonl`](../eval/newcheck/results/labels.jsonl) has the label, its cause and note. The stopped first run is in [`eval/newcheck/stopped-1/`](../eval/newcheck/stopped-1/). No source code is published.

**What it shows and does not show:**

- On 100 new pull requests from five apps, the four rules found almost nothing, and the one finding was wrong. False alarms were rare, but so were findings.
- It cannot show what the rules miss: a pull request with no findings may still have bugs.
- Purchases (IAP-TXN-LIFECYCLE), effect cleanup (RN-EFFECT-CLEANUP) and retain cycles (SW-RETAIN-CYCLE) had no findings at all, so nothing here says anything about their accuracy.

**Release:** "unclear" rules out v1.0.0. The owner may release v0.2.0 with the candidate rules, still marked experimental, or wait.

