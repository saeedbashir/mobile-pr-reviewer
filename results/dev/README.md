# Development runs

Every development run, rescored on 13 November 2026 with the scoring code at the commit that adds this file (`eval:score --force`). Each file's header names the commit the run itself used. **These are development numbers: the rules were written and tuned against these cases.** They are not results.

| File | Rules | Configuration | Status |
|---|---|---|---|
| dev-B0-1 | SW-RETAIN-CYCLE, IAP-TXN-LIFECYCLE | B0 | Current. Audited in `audit-1.md`. `B0-run1.md` is the same run as first scored |
| dev-B1-1 | same | B1 | Current |
| dev-C1-1 | same | C1 | Current |
| dev-C2-1 | same | C2 | Current |
| dev-B1V-1 | same | B1V | **Superseded.** The verifier's evidence check rejected true positives that quoted two places in the file; recall fell to about 90%. Fixed, then rerun as dev-B1V-2 |
| dev-B1V-2 | same | B1V | Current |
| dev-C3-1 | same | C3 | **Superseded**, for the same reason |
| dev-C3-2 | same | C3 | Superseded by dev-C3-3, after the purchase rule gained the restore look-alike |
| dev-C3-3 | same | C3 | Current |
| dev-rn-B0-1 | RN-EFFECT-CLEANUP, RN-ASYNC-RACE | B0 | Current |
| dev-rn-B1-1 | same | B1 | Current |
| dev-rn-C3-1 | same | C3 | Current |

**Not run:** C1, B1V and C2 on the two React Native rules.

## 17 November 2026: rules corrected against current documentation, and four candidate rules

These runs use a copy of the case folders taken at the commit named in each header, because other cases were being written at the time. The earlier runs above use the earlier rule text and 90 cases.

| File | Rules | Configuration | Status |
|---|---|---|---|
| dev-v2-B1-oldrules | the four version 1 rules, **old** text | B1 | Baseline on the 112 cases. Misses 9 of the 11 new bug shapes in at least 2 of 3 repeats, and reports 2 new look-alikes in every repeat |
| dev-v2-B1-1 | the four version 1 rules, corrected text | B1 | Superseded: the narrowed `assign(to:on:)` clause missed `r6-assign-on-self` in every repeat. Fixed in 28da6af |
| dev-v2-B1-2 | same, after the fix | B1 | Current. 100% recall, no false positives, no flips |
| dev-v2-C3-2 | same | C3 | Current. Same numbers. (A first C3 run stopped at the 2-million-token run cap and was discarded) |
| dev-new-B0-1 | SW-MAIN-THREAD, SW-TASK-LIFETIME, SW-SWIFTUI-OWNERSHIP, ERR-SWALLOWED | B0 | Audited: two task-lifetime look-alikes held a real swallowed error and were corrected before the rule files were written. B0 alone already reaches 94 to 100% recall, so these cases are easy too |
| dev-new-B1-1 | same | B1 | Current. 96 to 100% recall, no false positives |
| dev-new-C3-1 | same | C3 | Current. 83 to 100% recall. Its consistent misses are the two-file cases whose evidence sits in the other file, which the per-file pass cannot see |

The candidate rules are registered for development only; the Action refuses them until they have a test set and real-code labels.

## 18 November 2026: all nine rules together, after the sixth review

| File | Rules | Configuration | Status |
|---|---|---|---|
| dev-secret-B0-1 | RN-SECRET-STORAGE | B0 | Audited: one case was missed in every repeat because the change filter judged a finding by its first line only. Fixed in the filter (a022689) |
| dev-all-B1-2 | all nine (four version 1, five in development) | B1 | Current. 200 cases × 3: 100% recall for every rule, no false positives, 0.5% flips. 20.30 USD |
| dev-all-C3-2 | same | C3 | Current. 76 to 100% recall, no false positives. Its misses are two-file cases (main thread, SwiftUI ownership) whose evidence is in the other file. 36.76 USD |
| dev-v030-B1-1 | all nine, as in v0.2.1 plus the five in development | B1 | Current, 13 December 2026, CLI 2.1.341. 224 cases × 1: 100% recall for every rule except SW-TASK-LIFETIME (7 of 8; the model found the eighth but quoted too little code for grounding), no false positives on look-alikes or clean diffs. 8.26 USD |
| dev-errv2-B1-1 | ERR-SWALLOWED version 2 (first text) | B1 | Superseded by dev-errv2-B1-2. 33 cases × 3, with 4 new cases: 90% recall (missed the empty-catch purchase case, by design of that text), no false positives. 1.28 USD |
| dev-errv2-B1-2 | ERR-SWALLOWED version 2 | B1 | Current, 13 December 2026. 33 cases × 3: 100% recall, no false positives, no flips. 1.31 USD |

These runs use the rule text after the sixth review (8765453). On 19 November two rules changed slightly after the seventh review (SW-SWIFTUI-OWNERSHIP's fix for clause 4, SW-RETAIN-CYCLE's `stop()` excuse); these runs were not repeated. B1 is better than C3 on these cases and costs about half as much, so B1 stays the default. A first attempt (dev-all-B1-1) was stopped part-way when the review's fixes changed the rule files, and discarded.

**Summary of the 13 November runs:** every configuration found every planted bug, and the written criteria removed B0's look-alike false positives. The cases are too easy to separate configurations; see `audit-1.md`. The 17 November runs in the table above are not all at 100%.

## 28 November 2026: SW-RETAIN-CYCLE after the demo pull request

| File | Rules | Configuration | Status |
|---|---|---|---|
| dev-retain-B1-demo-fix | SW-RETAIN-CYCLE | B1 | Superseded on 30 November 2026 (see below). Current for the version 1 rule text. 33 cases × 1 (15 positives, 13 look-alikes, the clean diffs), including the new r4-observer-weak-timer: 100% recall, no false positives. 0.44 USD |

On the demo pull request, v0.1.0 flagged a `[weak self]` timer invalidated in `deinit`, as a consequence of an observer cycle in the same class. Clause 5 now says a block timer counts only when its block uses `self` strongly, and a new "Do not report" item stops one cycle being reported again on other lines. The case reproduces the demo file. One repeat only, so it shows the change did not cost recall; it is not a stability measurement.

## 30 November 2026: version 2, SW-RETAIN-CYCLE and objects that live as long as the app

Seven new development cases: three look-alikes, and four bugs the exemption must not hide. Both runs use the same 40 cases, B1, three repeats, and the scorer recorded in each file.

| Rule text | Recall | Look-alike false positives | File |
|---|---|---|---|
| Version 1 (`v1-rules-frozen`) | 19 of 19 | 3 of 16 (the three new ones) | [before](dev-retain-B1-v2-before.md) |
| Version 2, with the exemption | 19 of 19 | 0 of 16 | [after](dev-retain-B1-v2-lifetime.md) |

Every case gave the same result in all three repeats. Both files record commit `6beb8ef`. The new cases were not committed yet in either run, and neither was the rule change in the second, so that commit alone does not reproduce them. The case-set hash in each file identifies the cases.

**Check on real code.** The two held-out pull requests behind the five app-lifetime false positives (Kickstarter #2992 and Firefox #36837) were each reviewed three times with the version 1 rules and three times with the version 2 rules, using B1 and the four shipped rules. Version 1 reported all five in every run. Version 2 reported nothing in any run.

**These are tuning results.** The cases were written for this change, and the pull requests prompted it, so neither shows how well version 2 will do on new code. The other findings from the held-out window were not rerun.

## 30 November 2026: version 2, local reads and closures stored in another changed file

Ten new development cases, written before the rules changed. Each rule was run alone on its own cases plus the clean diffs that apply to it, with B1 and three repeats. "Before" is the rule text at `dd67f29`, which for RN-ASYNC-RACE is the version 1 text.

| Change | Recall before | Recall after | Look-alike false positives before | After | Files |
|---|---|---|---|---|---|
| RN-ASYNC-RACE: immediate local reads are not requests | 17 of 17 | 17 of 17 | 1 of 12 (the new one) | 0 of 12 | [before](dev-race-B1-v2-before.md), [after](dev-race-B1-v2-local-reads.md) |
| SW-RETAIN-CYCLE: another changed file may show the closure being stored | 21 of 21 | 21 of 21 | 0 of 19 | 0 of 19 | [before](dev-retain-B1-v2-cross-file-before.md), [after](dev-retain-B1-v2-cross-file.md) |

Every case gave the same result in all three repeats. All four files record commit `dd67f29`, but the new cases and the rule changes were not committed when they ran, so that commit alone does not reproduce them.

**The cross-file change did not change any result.** The model already reported both new bugs, although the old text excluded them. The change makes the text match what the reviewer does, so the bug-fix test can mark such bugs as in scope.

**Check on real code** (three runs of each, B1, the four shipped rules). The version 1 and version 2 rules were both run on the first three pull requests. Only version 2 was run on the last row.

| Held-out pull request | Version 1 | Version 2 |
|---|---|---|
| Rocket.Chat #7903, labelled false | Reported in 3 of 3 (one at line 341, not 324) | **Still reported in 3 of 3.** The database setting that makes the read immediate is in another file |
| Rocket.Chat #7804, labelled plausible | Reported in 3 of 3 | Reported in 3 of 3 |
| Kickstarter #2963, a real leak the version 1 text excluded | Reported in 3 of 3, and one run also reported the two older `item` bindings | Reported in 3 of 3, and now covered by the rule. No run reported the older bindings |
| Kickstarter #2992 and Firefox #36837, app-lifetime false positives | Not rerun (see the section above) | Nothing reported in 3 of 3 |

The held-out labels are unchanged: they judge the version 1 rules. As above, these are tuning results, not evidence about new code.

## 30 November 2026: version 2, all four shipped rules together

[dev-shipped-B1-v2](dev-shipped-B1-v2.md): every development case for the four shipped rules, 130 cases × 3 with B1, at `2c7b666` with nothing uncommitted. As in the Action, each review gets every shipped rule that applies to its files: two for Swift, three for React Native.

All 390 reviews succeeded on the first attempt. **Every case was right in all three runs**: all 65 bugs were found, and none of the 55 look-alikes or 10 clean diffs was flagged. The two unchanged rules, IAP-TXN-LIFECYCLE and RN-EFFECT-CLEANUP, had no misses or false positives beside the longer rules. 8.26 USD at API prices, run on a subscription.

The bar was set while the run was in progress, before any result was seen: version 2 is ready to freeze only if every review finishes and every case is right in all three runs. **Meeting it means ready to be tested, not accurate.** These cases are easy and helped shape the rules. Version 1 also had perfect scores on its development cases, and none of its 8 held-out findings was confirmed true.

## 30 November 2026: version 2 changes tried and taken out

The version 2 rules were not released. The shipped rules are version 1's again (`v1-rules-frozen`). These are tuning results on cases and pull requests that shaped the rules.

**Development cases.** At `3c73990`, all 136 cases for the four shipped rules were run three times with B1 ([scores](dev-shipped-B1-v2-final.md)). 407 of the 408 reviews were right. One missed a retain cycle (r7-nested-weak-sink-composite). In 30 more runs of that case for each set of rules, version 1 caught it 29 times, and the rules before and after the last changes caught it all 30 times. The misses look occasional, not caused by those changes. The good scores did not show the problems below.

**Real pull requests.** B1 with the four shipped rules, choosing files with the Action's code. "Before" is the rule text at `e863671`, and "final" is `3c73990`.

| Pull request | What it tests | Version 1 | Before | Final |
|---|---|---|---|---|
| Kickstarter #2934 | A real leak should be caught | 9 of 10 | 7 of 10 | **5 of 10** (and 1 of 3 earlier) |
| Mattermost #10125 | A false alarm should not appear | 0 of 13 | 4 of 13 | **7 of 30** |
| Kickstarter #2882 | The `VideoFeedCell` false alarm should not appear | 4 of 9 (6 of these runs are in the last table) | 5 of 6 | 0 of 3 |
| Kickstarter #2992, Firefox #36837 | Five app-lifetime false alarms should not appear | All five, in 3 of 3 | None in 3 of 3 | None in 3 of 3 |

The runs in a row were not all made at the same time. Only the 10-run results for #2934 compare all three sets of rules side by side. "Before" for Mattermost leaves out the tuning run, which also reported it and chose its files with different code. The app-lifetime row's "before" result is from `9fb8c57`, which has the same rules. Both Mattermost and #2934 looked worse with version 2. The samples are small, so this is not proof, but it was enough not to release version 2.

**Causes were not found.** Removing the sentence first blamed for the Mattermost false alarm changed nothing: 3 of 10 before and after. Removing another sentence gave 2 false alarms in 10, against 1 in 10 unchanged. In a second test, removing that sentence, a "Known gaps" note, or both gave 1 in 10 each, against 3 in 10 unchanged. The unchanged rules varied that much between tests, so this is too close to pick a cause. It turned out that the reviewer also reads each rule's provenance section, including "Known gaps", because only the examples are removed.

**Two short fixes, tested separately on version 1.** Each had to help and not miss more real leaks. A usage limit stopped the test after 67 of 145 reviews, so most checks are incomplete.

| Check | Version 1 | App-lifetime objects (+317 characters) | `UIHostingConfiguration` (+142 characters) |
|---|---|---|---|
| Firefox #36837 false alarms | Not rerun | **2 of 5: fails** | – |
| Kickstarter #2992 false alarms | Not rerun | 0 of 5 | – |
| #2882 `VideoFeedCell` false alarm | 3 of 6 | 4 of 5 (not a target of this fix) | 0 of 6 so far |
| #2934 leak caught (30 planned) | 6 of 7 | 7 of 7 | 6 of 6 |
| #2882, #2963 and #6341 leaks caught | #2882 only: 6 of 6 | 5 of 5 each | 6 of 6 (10 planned), 5 of 5, 5 of 5 |

The app-lifetime fix failed its pass mark, which allowed no false alarms. The `UIHostingConfiguration` fix looks good so far, but its test is not finished. **Neither is in the rules.**

## 1 December 2026: the `UIHostingConfiguration` fix, first check finished

Eight more reviews (0.81 USD at API prices) brought Kickstarter #2882 to the planned 10 runs with each set of rules. The pass marks were set before any of these runs.

| Kickstarter #2882, 10 runs each | Version 1 | Version 1 with the fix | Pass mark |
|---|---|---|---|
| `VideoFeedCell` false alarm | 5 | **0** | 0 with the fix, and at least 3 with version 1 |
| Real leak caught (both places) | 10 | **10** | 10 with the fix |

**This check passed, but the fix is not in the rules yet.** On #2963 and #6341, it has already caught the leaks in all 5 planned runs of each. Still to do: #2934, where 30 runs with each set of rules are planned (6 with the fix and 7 with version 1 so far), and then the development cases. These pull requests shaped the fix, so this is still tuning, not accuracy on new code.

## 1 December 2026: Kickstarter #2934 again, and a correction

Eleven more reviews (1.02 USD at API prices) brought #2934 to 12 of the 30 planned runs with each set of rules:

| Kickstarter #2934 | Leak caught |
|---|---|
| Version 1 | **7 of 12** |
| Version 1 with the `UIHostingConfiguration` fix | 11 of 12 |

The fix is not behind, so its test can go on. The pass mark applies only after 30 runs each. Its lead may be chance, and it is not evidence that the fix finds more leaks.

**Correction: the evidence that version 2 missed this leak more often is weaker than stated above.** The side-by-side test gave version 1 9 of 10 and version 2 5 of 10. Version 1 then caught it in only 7 of 12 runs in this test. Over both tests, version 1 caught it in **16 of 22** runs. The final version 2 rules caught it in 6 of 13 (5 of 10 and 1 of 3). The difference could be chance (one-sided Fisher's exact test: p = 0.07 side by side, and 0.11 over all these runs). The runs were not all made at the same time. **Even version 1 does not catch this leak reliably.**

The Mattermost false alarm is separate. It came from RN-ASYNC-RACE, and these runs do not change it. The #2934 result was the main reason given for also taking out version 2's SW-RETAIN-CYCLE changes, **and that reason is now weak.** It does not show that version 2 is better, or that it should be put back. Those changes would need to be tested one at a time.

## 1 December 2026: Kickstarter #2934 finished, and the Swift cases planned

**The #2934 check is finished: all 30 planned runs with each set of rules.** The pass mark, set before the first run, was at most 3 fewer catches with the `UIHostingConfiguration` fix than with version 1.

| Kickstarter #2934, 30 runs each | Leak caught |
|---|---|
| Version 1 | 19 |
| Version 1 with the fix | **26: passes** |

The fix is 7 catches ahead, but this check was only for catching fewer. Results were looked at after each batch, this is one pull request that shaped earlier changes, and there is no clear reason the fix would help here. **This is not evidence that the fix finds more leaks.** Version 1 missed this real leak in 11 of 30 runs, so one review can easily miss it.

With #2882 (no false alarm in 10 runs, against 5 in 10 for version 1), and #2963 and #6341 (caught in all 5 runs of each), **the fix has passed all its checks on real pull requests.** It is still not in the rules. The Swift development cases come next.

### Swift development cases: expected results, written before any run

Only the cases with Swift code will be run: **65 cases × 3 = 195 reviews.** The fix changes only SW-RETAIN-CYCLE, and reviews with no Swift files do not get that rule, so their instructions stay the same. The rules are version 1's with the fix, and nothing else. The reviews run in three passes over all 65 cases, stopping between passes.

| Cases | Expected | Why |
|---|---|---|
| `l15-app-delegate-observer`, `l15-shared-instance`, `l15-store-middleware` | **Wrong.** Any result is reported, but does not count for or against the fix | Written for a version 2 exemption that is not in these rules. The version 1 rule flagged each one in 3 of 3 runs |
| `r9-cross-file-owned-view`, `r9-cross-file-cell` | **Not scored.** Any result is reported | Written for a version 2 change. The version 1 text does not cover closures stored in another file, so it has no right answer for these |
| `l17-hosting-configuration-content` | Not flagged | This is what the fix is for |
| `r17-hosting-stored-closure`, `r17-hosting-binding` | Caught | The fix must not hide these |
| The other 57 cases, including the three `l16` cases | Right | No known reason to fail. The `l16` cases have never been run with exactly the version 1 text |

**Pass mark:** each of the 60 scored cases is right in all three runs. If one is wrong in one run, the fix is on hold until that is looked into. If one is wrong in two or three runs, the fix fails. Once a case has been wrong twice, no more passes are run.

## 1 December 2026: Swift development cases with the `UIHostingConfiguration` fix

Three passes over the 65 Swift cases, with B1, version 1's rules and the fix, and nothing else. The expected results and pass mark above were published first, in `bb66c9b`. All three passes used that commit, with no uncommitted changes, and the same rules, cases, scorer, model and settings. All 195 reviews finished. They cost 3.92 USD at API prices.

| 60 scored cases | Right | Wrong |
|---|---|---|
| Pass 1 | 60 | 0 |
| Pass 2 | **59** | 1 false alarm, on `r4-observer-weak-timer` |
| Pass 3 | 60 | 0 |

- **In every pass,** `l17-hosting-configuration-content` was not flagged, both `r17` bugs were caught, and so was every real bug in the scored cases.
- **The 5 cases that are not scored** went as expected in every pass. The three `l15` cases were flagged, and both `r9` cases were reported.

**The fix did not meet the pass mark, which was every scored case right in all three passes.** One case was wrong once, so the fix went on hold, as planned. In that case, the reviewer caught the real bug but also reported the safe `[weak self]` timer, with this explanation: "This is not a retain cycle. [...] the rules say to report that capture once and not its consequences."

**The check made during the hold.** Its rules were set before it ran: two or more extra false-alarm runs with the fix would fail it. The case was run 10 more times with each set of rules, taking turns (0.48 USD).

| `r4-observer-weak-timer`, 10 runs each | Real bug caught | Timer flagged |
|---|---|---|
| Version 1 | 10 | 0 |
| Version 1 with the fix | 10 | 0 |

There is no sign that the fix caused the false alarm, but this check is too small to rule out a rare effect. With the fix, the timer was flagged in 1 of 13 runs: three passes and these 10. The case has nothing to do with `UIHostingConfiguration`. Pass 2 still counts as 59 of 60. **Whether to use the fix is the owner's decision, not an automatic pass. It is not in the rules yet.**

**A separate problem: findings that say there is no bug.** A wide text search, with every match read by hand, covered the explanations saved up to pass 2: 3,514 findings on development cases and 55 from real code. It found only this one. It could have missed other wording. The Action could post a comment like this, and nothing prevents that yet.

## 1 December 2026: the `UIHostingConfiguration` fix is kept, and the app-lifetime test is planned

**The owner chose to keep the `UIHostingConfiguration` fix** after seeing the results above, including the missed pass mark. It is saved for a later combined release and is not in the rules yet. This is the full line it changes, under "Do not report":

> - Non-escaping closures: `map`, `filter`, `forEach`, `sorted`, `UIView.animate`, `withAnimation`, and the content closure of `UIHostingConfiguration` (but the view keeps any closure or `Binding` created inside it, so check those as usual).

### The longer app-lifetime wording: plan, written before any run

**What is tested:** version 1's rules with only version 2's app-lifetime wording (1,137 more characters). That is the "Do not report" item and the sentence added to clause 8, word for word from `dd67f29`. The item did not change afterwards in version 2. The "Known gaps" note from that commit is left out. It says these objects are "reported" when the evidence is in another file, and the reviewer also reads that section. The `UIHostingConfiguration` fix is not included, so only one change is tested at a time.

**Why:** with all of version 2's rules, none of the five app-lifetime false alarms appeared in any run. Version 1 reported all five in each of 3 runs. The 317-character version failed, because the Firefox false alarms came back in 2 of 5 runs. Those version 1 results are used as the comparison in steps 1 and 2, so **they were not made at the same time as the new runs**. Only step 4 runs both sets of rules side by side.

The steps run in this order, and a failed step ends the test. Costs are estimates at API prices.

| Step | Reviews | Pass mark | Cost (USD) |
|---|---|---|---|
| 1. Firefox #36837 | 10 | No app-lifetime false alarm in any run. Stop at the first one | 1.50 |
| 2. Kickstarter #2992 | 5 | The same | 0.90 |
| 3. Leaks in Kickstarter #2882 and #2963 and Wikipedia #6341 | 5 each | Each is caught in every run. One miss puts the change on hold. Two misses on the same leak fail it | 2.05 |
| 4. Kickstarter #2934 | 30 with each set of rules, taking turns, in batches of 12 | At most 3 fewer catches than version 1 after 30 runs each. Stop if it is more than 3 behind after any batch. Being ahead is not an early pass | 5.90 |
| 5. The 65 Swift development cases | 3 passes | Each of the 62 scored cases is right in every pass. A case wrong once puts the change on hold. A case wrong twice fails it | 3.90 |

**Step 5, expected results.** `l17-hosting-configuration-content` and both `r9` cases are reported but not scored, because they test changes that are not in these rules. The other 62 cases should be right. Seven of them matter most: the three `l15` cases must not be flagged, and `r8-app-delegate-repeated`, `r1-scene-delegate`, `r1-manager-per-screen` and `r4-store-unknown-lifetime` must be caught. Those four check that the wording does not hide real bugs.

**Limits:** these pull requests and cases shaped the wording, so passing would not show accuracy on new code. Ten clean runs would not rule out a rare false alarm. If the true rate were 10%, 10 runs would all be clean about 35% of the time.

## 1 December 2026: the longer app-lifetime wording passed every step

The plan and pass marks above were published first, in `ec52f8d`. All 285 planned reviews ran and finished, for 14.33 USD at API prices. The rules were version 1's with only the longer wording, except for the 30 version 1 runs in step 4.

| Step | Result | Pass mark |
|---|---|---|
| 1. Firefox #36837 | 0 of 10 runs had a false alarm | 0 |
| 2. Kickstarter #2992 | 0 of 5 runs had a false alarm | 0 |
| 3. Leaks in #2882, #2963 and #6341 | Each caught in 5 of 5 runs, in the places set before the run | 5 of 5 each |
| 4. Kickstarter #2934, 30 runs each, taking turns | Caught in **24** runs, and in 17 with version 1 | At least 14 (at most 3 fewer than version 1) |
| 5. Swift development cases, three passes | **186 of 186** scored results right (62 in each pass) | All right |

- **Step 5's seven key cases were right in every pass.** The three safe app-lifetime cases were not flagged, and all four real bugs that could look like them were caught.
- **The `VideoFeedCell` false alarm** appeared in 4 of 5 runs of #2882 and 1 of 5 of #2963. The `UIHostingConfiguration` fix is meant to stop it, but these rules do not include that fix. For the same reason, `l17` is not scored here, and it was flagged in one pass of three. Both `r9` cases, which are also not scored, were reported in every pass.
- **Being ahead on #2934 is not evidence that the wording finds more leaks.** That step was only for catching fewer. The other fix was also 7 ahead there, with no clear reason. Version 1 caught this leak in 17 of 30 runs here and 19 of 30 in the other fix's test, so it often misses it.
- **Before step 5's first pass,** a mistake in the script's check for earlier passes stopped it before any review. Only that check was changed. The scoring was not.
- **This is still tuning.** These pull requests and cases shaped the wording, and steps 1 and 2 are compared with earlier version 1 runs.

**After the last pass, the owner asked to go on to the next phase, which is testing both changes together.** Neither change is in the rules yet.

### Both changes together: plan, written before any run

**What is tested:** version 1's rules with the `UIHostingConfiguration` fix and the longer app-lifetime wording, and nothing else. Each passed its own checks on real pull requests, but together they could still interact. The steps run in this order, and a failed step ends the test. Costs are estimates at API prices.

| Step | Reviews | Pass mark | Cost (USD) |
|---|---|---|---|
| A. False alarms | Firefox #36837 10, Kickstarter #2992 5, Kickstarter #2882 10 | No app-lifetime or `VideoFeedCell` false alarm in any run. Stop at the first one. The #2882 leak is caught in all 10 runs: one miss puts the test on hold, and two fail it | 3.40 |
| B. Leaks | Kickstarter #2963 and Wikipedia #6341, 5 each | Each is caught in every run. One miss puts the test on hold. Two misses on the same leak fail it. A `VideoFeedCell` false alarm puts it on hold | 1.55 |
| C. Kickstarter #2934 | 30 with each set of rules, taking turns, in batches of 12 | At most 3 fewer catches than version 1 after 30 runs each. Stop if it is more than 3 behind after any batch | 5.90 |
| D. The 65 Swift development cases | 3 passes | Each of the 63 scored cases is right in every pass. A case wrong once puts the test on hold. A case wrong twice fails it | 4.20 |

A leak counts as caught in the same places as in step 3 above. In step D, only the two `r9` cases are not scored. `l17-hosting-configuration-content` and the three `l15` cases must not be flagged. Both `r17` bugs and the four real bugs from step 5 above must be caught.

**Before step C,** there is a decision to make about findings that say there is no bug (see above). A fix could change the instructions for every rule. Steps C and D would then have to be run again, so it is cheaper to decide first.

## 1 December 2026: both changes together passed every step

The plan and pass marks above were published first, in `3eb6b3f`. All 290 planned reviews finished, for 14.89 USD at API prices. The rules were version 1's with the `UIHostingConfiguration` fix and the longer app-lifetime wording, except for the 30 version 1 runs in step C.

| Step | Result | Pass mark |
|---|---|---|
| A. False alarms | Firefox #36837: 0 of 10 runs. Kickstarter #2992: 0 of 5. `VideoFeedCell` in #2882: 0 of 10. The #2882 leak was caught in 10 of 10 | No false alarms, and the leak caught every time |
| B. Leaks | #2963 and #6341 each caught in 5 of 5 runs. `VideoFeedCell` was not flagged in #2963 | 5 of 5 each |
| C. Kickstarter #2934, 30 runs each, taking turns | Caught in **23** runs, and in 19 with version 1 | At least 16 (at most 3 fewer than version 1) |
| D. Swift development cases, three passes | **189 of 189** scored results right (63 in each pass) | All right |

- **Step D's 10 key cases were right in every pass:** the four safe cases were not flagged, and the six real bugs were caught. Both `r9` cases, which are not scored, were reported in every pass.
- **In step B,** the reviewer also reported two other places in #2963. They are real leaks of the same kind, in older code next to lines that the pull request changed.
- **Step C was only for catching fewer.** Being ahead of version 1 does not show that the combination finds more leaks. It missed this one in 7 of 30 runs. Over this test and the two before it, version 1 caught it in **55 of 90** runs.
- **What was not shown:** that the combination is better than either change alone. They were not run side by side, and 23 of 30 on #2934 is close to their 26 and 24. Only the combination stopped both kinds of false alarm in these tests. The other three shipped rules did not change, so the Rocket.Chat #7903 false alarm is still there. These pull requests and cases shaped both changes, so **this is tuning, not accuracy on new code.**
- **Findings that say there is no bug:** before step C, the owner chose not to change the reviewer's instructions. With one case in the 3,569 saved findings searched, a fix could not be measured, and it might also hide real bugs. The README now lists this as a limitation.

**The combination is not in the rules, and nothing has been released.** Whether to keep it is the owner's decision.
