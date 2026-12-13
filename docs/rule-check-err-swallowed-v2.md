# Rule check: ERR-SWALLOWED version 2

Written 13 December 2026, before any review in this check. The bar below is committed before the first review.

## Why

In the [rule check for v0.3.0](rule-check-v030.md#result-13-december-2026), ERR-SWALLOWED was the only rule in development that found anything: 6 findings in 100 pull requests, 2 true and 4 plausible. The plausible ones were deliberate best-effort calls, errors ignored on purpose, a failure that corrected itself, and a dropped error the pull request did not introduce. Version 2 of the rule reports only a failure the code hides: the code carries on as if the call succeeded. Purchases, restores and payments are reported even when nothing on screen changes. The changes are in [the rule file](../rules/err-swallowed.md).

Because version 2 was written after reading those 6 findings, it is tested here on projects it has not seen.

## What was done first

- **Development runs** ([dev-errv2-B1-2](../results/dev/dev-errv2-B1-2.md)): 33 development cases, 3 reviews each, including 4 new ones based on the patterns above (3 look-alikes and 1 hidden failure). 100% recall, no false positives, no flips. These are development numbers: the rule was tuned on these cases.

## The pull requests

- **Projects:** group 3 of the new-project check's frozen selection procedure ([sections 2 and 3](new-project-check.md#2-choosing-the-projects)): the next 3 Swift and 2 React Native open-source apps in hash order, after groups 1 and 2. That check allowed two groups; the third is produced by the same code with only that limit raised, in a temporary copy, and the code checks that groups 1 and 2 come out exactly as published. Libraries and SDKs are removed before any review, with reasons, and the next project in order takes their place.
- **Pull requests:** 20 per project, merged from 1 July to 30 November 2026, in hash order. 100 in total.
- The list and its hash are published here before the first review.

**The list** ([eval/rulecheck/list-errv2.json](../eval/rulecheck/list-errv2.json), hash `7fc4d4743bc0fa837700f84df72672f22136cd6a767c708eb8c558ccf703d957`):

| Project | Kind | Stars | Licence |
|---|---|---|---|
| [swellweb/targetBridge](https://github.com/swellweb/targetBridge) | Swift (macOS app) | 373 | MIT |
| [session-foundation/session-ios](https://github.com/session-foundation/session-ios) | Swift (private messenger) | 181 | GPL-3.0 |
| [ilyas-hallak/romm-ios-app](https://github.com/ilyas-hallak/romm-ios-app) | Swift (iOS client for RomM) | 207 | MIT |
| [swarajbachu/zuse](https://github.com/swarajbachu/zuse) | React Native (Expo app in `apps/mobile/`) | 250 | AGPL-3.0 |
| [ZhangYukwiver/DouyinDataReview](https://github.com/ZhangYukwiver/DouyinDataReview) | React Native (desktop and Android app) | 124 | MIT |

**Removed before any review**, all libraries or SDKs whose example apps passed the app check: mixpanel/mixpanel-swift (an analytics SDK), dissolve-ui/dissolve (UI components), JimmyDaddy/react-native-image-marker (a native module) and amplitude/Amplitude-TypeScript (an analytics SDK). Claude made these calls; they are recorded with reasons in [eval/rulecheck/decisions.json](../eval/rulecheck/decisions.json), and the next project in hash order took each place. Stars are as recorded when the list was made.

## Running it

- Configuration B1, the Action's default, with the four shipped rules and ERR-SWALLOWED version 2, as a user would enable it. Model `claude-sonnet-5-5`, effort medium, Claude Code CLI 2.1.341. One review per pull request.
- **Spend limit:** 30 USD at API prices.

## Labelling

**Two separate Claude agents label each distinct finding blind**, from the code at the pull request's head, read-only. Neither sees the other's labels or the session's view. Labels are true, plausible or false, with the same definitions as the v0.3.0 check. **A finding counts as true only if both labellers say true.** The labels are Claude's, not a person's, and every published number says so ([dated change](new-project-check-labelling-change.md)).

## The bar

ERR-SWALLOWED version 2 **ships in v0.3.0** (opt-in, like the other rules) if it has **at least 2 distinct findings that count as true, and at least half of its distinct findings count as true**. Otherwise it stays in development.

Findings from the four shipped rules are reported but not gated. Results are published whatever they are.

## Result, 14 December 2026

**ERR-SWALLOWED version 2 does not ship.** It stays in development. v0.2.1 remains the latest release.

- **Reviews:** 100 pull requests, none failed. Cost 22.63 USD at API prices, on the subscription.
- **Findings:** 8 distinct findings: 2 ERR-SWALLOWED, 4 RN-ASYNC-RACE and 2 SW-RETAIN-CYCLE. All labels are in [eval/rulecheck/labels-errv2.json](../eval/rulecheck/labels-errv2.json), with both labellers' reasons. **The labels are Claude's, not a person's.**

| Rule | Finding | Labeller A | Labeller B | Counts as |
|---|---|---|---|---|
| ERR-SWALLOWED | zuse#259, the composer clears the text before a send that has no `catch` | plausible | true | plausible |
| ERR-SWALLOWED | zuse#787, empty `.catch` on a resend | false | false | false |
| RN-ASYNC-RACE | zuse#439, `archives.tsx`: an older list can overwrite a newer one | true | true | **true** |
| RN-ASYNC-RACE | zuse#439, `usage.tsx` | plausible | plausible | plausible |
| RN-ASYNC-RACE | zuse#439, `resolve-conflict.tsx` | plausible | plausible | plausible |
| RN-ASYNC-RACE | zuse#439, `developer-tools.tsx` | plausible | plausible | plausible |
| SW-RETAIN-CYCLE | romm-ios-app#217, `AppViewModel.swift:88`, an observer on a near-app-lifetime view model; the code predates the PR | plausible | plausible | plausible |
| SW-RETAIN-CYCLE | romm-ios-app#217, `AppViewModel.swift:100`, an observer the PR did not touch | plausible | plausible | plausible |

**Against the bar:** ERR-SWALLOWED needed at least 2 findings that count as true. It had none.
- **zuse#787:** the failure is not hidden. The app's command bus records the failed resend, and the message shows "Not delivered" again. The empty `.catch` only stops a duplicate unhandled rejection.
- **zuse#259:** the labellers split. The typed text is lost on failure, but the error is not swallowed: it escapes as an unhandled rejection, and no message appears.

**What this shows:**
- **Narrowing worked on precision, but left almost nothing to find.** Version 2 found 2 candidates in 100 pull requests, against 6 for version 1 in the [v0.3.0 check](rule-check-v030.md#result-13-december-2026), and neither counts as true.
- **The shipped rules found 6 candidates, 1 of them true.** Five of the six RN-ASYNC-RACE and SW-RETAIN-CYCLE findings were plausible: the pattern was present, but stale data was unlikely, or the code predated the pull request.
- **Across 200 new pull requests in two checks, the tool found 3 bugs that both labellers would call true:** 2 in the v0.3.0 check and 1 here.
