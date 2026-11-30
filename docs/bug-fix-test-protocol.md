# Bug-fix test protocol

> **Approved by the owner on 30 November 2026**, before any version 2 rule change and before any search for bug fixes. Frozen by the signed tag `v2-protocol-frozen`.
>
> The owner chose to count every bug in a rule's class in the main recall result, even if the rule's wording leaves it out, and to use up to 300 new pull requests for the false-alarm test. No second labeller had been named when this was approved.

This sets how the version 2 rules will be tested ([ADR 11](adr/0011-bug-fix-test-set.md)). It covers the four shipped rules. Everything here is fixed before version 2 work starts. Any later change needs a dated note saying what had been seen by then.

## Order

1. Freeze this protocol with a signed tag, `v2-protocol-frozen`.
2. Write version 2 using development data only. Freeze the rules, prompt, model, effort, CLI version, limits and scorer with a signed tag, `v2-rules-frozen`.
3. Build the repository list, then collect, screen and check the cases. The Action is not run on any of them.
4. Publish the hash of the case list in a signed tag, `v2-cases-frozen`.
5. Run the test once and publish the result, good or bad.

The collection and scoring scripts are built and tested before step 2, using made-up repositories or ones excluded below.

## 1. Repositories

A script builds the list once, after `v2-rules-frozen` and before any search for fixes. It searches GitHub separately for Swift and for TypeScript. A repository qualifies if it:

- is public, has an open-source licence, and is neither archived nor a fork;
- has at least 500 stars and at least 50 pull requests merged in the fix window (section 2);
- is an app. A Swift repository has an Xcode project with an application target. A TypeScript repository has a `package.json` that depends on `react-native`, plus an app configuration or an `ios/` or `android/` folder. The owner removes libraries, templates and sample apps, giving a reason for each, before any fixes are searched.

Take the 40 qualifying repositories with the most stars for each language, or all of them if there are fewer. Ties are broken by name.

**Left out completely:** every repository used so far (Open edX iOS, Bluesky, Wikipedia iOS, Kickstarter iOS, Firefox iOS, Mattermost Mobile, Rocket.Chat React Native and Expensify), forks of them, any repository owned by the owner or an employer or client, and any repository whose code was used to write or tune version 2.

## 2. Finding fixes

**Fix window:** fixes merged from the day after the reviewer model's training cutoff until the date of `v2-rules-frozen`. The cutoff is taken from Anthropic's published model documentation and recorded, with its source, at `v2-rules-frozen`. If only a month is published, the window starts on the first day of the next month. If no cutoff is published, work stops until a dated change to this protocol sets the start date, before any search.

The script searches the titles and descriptions of merged pull requests for these exact phrases:

| Rule | Bug class, independent of the rule's clauses | Search phrases |
|---|---|---|
| SW-RETAIN-CYCLE | An object is kept alive by something it owns or registered, so it is never released | `retain cycle`, `reference cycle`, `memory leak`, `weak self` |
| IAP-TXN-LIFECYCLE | A store purchase is finished or acknowledged before delivery, or never | `finishTransaction`, `finish transaction`, `unfinished transaction`, `acknowledge purchase` |
| RN-EFFECT-CLEANUP | A listener, subscription or timer started by a React effect outlives it | `memory leak`, `missing cleanup`, `effect cleanup`, `remove listener`, `clearInterval`, `clearTimeout` |
| RN-ASYNC-RACE | An older asynchronous result replaces newer state | `race condition`, `stale response`, `stale request`, `out of order`, `AbortController` |

- SW-RETAIN-CYCLE uses the Swift list and the two RN rules use the TypeScript list. IAP-TXN-LIFECYCLE uses both. Swift files in a TypeScript repository, and the reverse, do not count for the single-language rules.
- If a search reaches GitHub's 1,000-result limit, the script splits it by date until every part is below the limit. Incomplete results are retried. If they stay incomplete, collection stops.
- Duplicate results are removed, then each rule's results are sorted by the SHA-256 of `owner/name#number`. They are screened in that order, so nobody chooses which to look at first.

## 3. Screening

A fix is accepted only if all of these hold:

1. **The developers describe the bug.** The pull request, a commit in it or a linked issue says what went wrong, and it fits the bug class above. The search phrase alone is not enough.
2. **The code agrees.** The diff fixes that bug in a file the Action reviews. Reverts, dependency updates, preventive clean-up and changes only to tests or generated files do not count. Neither do fixes whose author is a bot account.
3. **The bug is at a clear place.** It has one file and one anchor line, chosen by the rule's anchoring convention in the code before the fix. A fix for several bugs gives one case for each bug that qualifies separately.

**Whether the rule covers the bug is not a condition.** Each case is marked `in_scope` or `out_of_scope` against the frozen rule text, before the run. Bugs the rule leaves out still count in the main result.

An AI model may suggest a decision, but must quote the developers' description and the code. Every accepted and rejected candidate is recorded, with its reason. Screening for a rule stops at 30 complete cases that have passed sections 3 and 4, or when the candidates run out. Each repository can supply at most 3 cases per rule. Several fixes for one original bug count once, using the first in screening order.

## 4. Finding the pull request that introduced the bug

1. Start from the fix's parent commit. Run `git blame -w -M -C` on the changed or deleted lines that caused the bug. If the fix only adds code, such as a missing cleanup, blame the anchor line.
2. Trace back past moves, renames and formatting changes to the first commit where the bug exists. The bug may come from a line that was removed, or from a different line than the one blamed, so check the parent commit too.
3. That commit must belong to exactly one merged pull request. The bug must be absent from that pull request's merge base and present at its final head, in code the pull request changed.

If any step is unclear, the candidate is rejected as `not traceable`. The original pull request can have any date, so the model may have seen it, or the buggy code, in training. The share of cases where it was merged before the cutoff is reported.

Each case records the repository, the fix and original pull requests, the commit IDs, the file, anchor line and line range, the rule, the scope mark, links to the evidence and the screening reason. **No source code or author names are published.** The script fetches the code at those commits into the git-ignored cache. Before the case list is frozen, it records a hash of every file it fetched. If a repository or commit later disappears, the case stays in the result as `not run`.

## 5. The owner's check, before the run

A script picks the sample using the SHA-256 of `owner/name#number:rule`:

- **Accepted:** 25% of each rule's cases, rounded up, with at least 10 per rule, or all of them if there are fewer.
- **Rejected:** 10 per rule, or all of them if there are fewer, including `not traceable` ones.

The owner checks the bug, location, original pull request and scope mark. If more than 10% of a rule's accepted sample is wrong, the owner checks all of its accepted cases. If more than 10% of its rejected sample is wrong, all of its rejected candidates are screened again and the owner checks every one that is then accepted. Wrong cases are corrected or removed. If that leaves a rule below 30 cases, screening continues in the same order, and the owner checks every case added. All changes are recorded. This is finished before `v2-cases-frozen`, and before the Action has run on any case.

## 6. The run and recall

- **Setup:** B1 with the four shipped rules only, and everything else as frozen at `v2-rules-frozen`. Each original pull request is reviewed at its final head against its merge base, three times, even if it contains several cases.
- **Limits:** the Action's normal file, size and token limits apply. If they leave out the bug's file, that is a miss.
- **Failures:** a network or service failure is retried up to twice. Other failures, and runs that still fail, count as misses and are listed.
- **A match** is decided by the frozen scorer: the same rule, in the same file, inside the same innermost construct as the anchor. If the construct has several known bugs, the finding must cover only that bug's anchor. Other findings are listed but not labelled, so they do not affect recall.
- **Explanation check:** the owner then reads every match. The published table also shows recall counting only findings that explain the right bug. This second figure is not blinded.

**Main result:** for each rule, the mean recall over the three runs, across all its cases, in scope or not. The 95% interval comes from a bootstrap that resamples whole repositories. The same figure for `in_scope` cases only is reported next to it and labelled as secondary.

| Cases for a rule | What is published |
|---|---|
| At least 20, from at least 5 repositories | Recall, its interval and the counts. The plan's 60% floor applies to the main result |
| 1 to 19, or fewer than 5 repositories | Counts only, with no percentage. Recall is "not measured" |
| None | "Not measured" |

Missing cases are not replaced with written, injected or AI-generated ones. A wrong case found after the run goes into a dated errata file. The original and corrected scores are both published, and the model is not run again.

## 7. False alarms on new pull requests

This is a separate test, using the same frozen setup and repository list.

- **Pull requests:** only ones that change a reviewable Swift, TypeScript or JavaScript file, were merged after `v2-rules-frozen`, and are not fixes or original pull requests in the bug-fix test. Bot-authored ones are left out. Four weeks after that tag, the script orders each repository's pull requests by the SHA-256 of `owner/name#number`. It takes one from each repository in turn, in name order, until it has 300 or runs out. The list's hash is published in a signed tag, `v2-fresh-prs-frozen`, before the run. No pull requests are added after that, whatever the results.
- **Run:** each is reviewed once, at its final head. Failures are retried as in section 6, and any that still fail are listed. They do not count as clean.
- **Labels:** the owner labels every distinct finding without seeing any AI label. If a second person is available, they label at least 20% separately, chosen by hash, and the agreement is published. Otherwise the results say there was one labeller. Labellers know the tool made the findings, so they are not blinded to that.
- **Definitions:** **true** means a realistic defect at that place that the frozen rule covers. **Plausible** means it depends on something the labeller cannot establish from the pull request or the repository at that commit. Everything else is **false**. Plausible counts as false in the main result and is also shown separately. Labels are committed before any AI label is made, and later changes are recorded as errata with the original label kept.
- **Published:** findings per 100 reviewed pull requests, and the counts for each rule. With at least 20 distinct findings, a rule also gets a precision figure and an interval from a bootstrap that resamples whole repositories. If that interval has no width, because every finding has the same result, the Wilson interval is shown with a warning that findings in one repository are not independent. With fewer than 20, precision is "not yet validated on real code".

The plan's precision thresholds apply to rules with at least 20 findings: 80% or more meets the target; 70% up to 80% ships marked below target; under 70% is removed. With fewer than 20, a rule stays off by default and marked as not validated. Rules that miss the recall floor also stay off by default, with their numbers shown. Every rule is already off until a workflow names it, so each one also gets a visible status in the README.

## Known limits

- Fixed and clearly described bugs may be easier to find than typical bugs. The search phrases favour bugs described in those words, in English.
- Popular open-source apps may not represent private or smaller ones.
- AI-assisted screening can favour bugs that AI finds easy to recognise. Checking rejected candidates helps but does not remove that bias. Bugs that cannot be traced to one pull request are missing.
- Recall covers only the bug classes above. It says nothing about other bugs.
- Other people's code can change or be deleted. The published hashes can prove that a copy matches, but they cannot restore it.
