# Results so far

Every evaluation of mobile-pr-reviewer is published, good and bad. This page collects them. The [README](../README.md#how-accurate-is-it) has the short version.

- **On 100 new pull requests from five open-source apps (v0.2.0's rules): 1 finding, and it was false.** All 100 were reviewed. The rules almost never fired, so this says little about their accuracy, and nothing about purchases, effect cleanup or retain cycles, which had no findings. **The finding was labelled by Claude, not by a person.** ([new-project check](new-project-check.md#result))
- **On code the rules had not seen: none of version 1's 8 findings was confirmed true** (1 plausible, 7 false). That is from 296 public pull requests in six codebases, with the rules frozen first. Five of the false ones flagged objects meant to live as long as the app, which v0.2.0's SW-RETAIN-CYCLE is meant to leave alone. The unshipped ERR-SWALLOWED rule had 3 true and 4 false. An AI reviewer labelled the findings; the owner then corrected and reviewed the labels after seeing the results, so they are not independent human labels. The sample is small. ([held-out results](../eval/realworld/heldout-1.md))
- **On tuning code:** 27 distinct findings in 119 commits from four private apps; an AI labeller judged 23 true, 4 plausible and none false. On 63 public pull requests (Open edX iOS and Bluesky) it posted 5: 1 true, 3 plausible, 1 false. ([summary](../results/realworld-summary.md))
- **Against linters:** on the same bug cases, SwiftLint and ESLint caught 2 of 40, both by accident. ([baseline](../results/dev/linter-baseline.md))
- **Injected bugs:** 24 of 24 found in real files.
- **Repeatability:** on one real leak, version 1's rules found the bug in only 55 of 90 reviews. ([results](../results/dev/README.md))
- **Not yet measured:** recall and precision per rule. They will come from real bug fixes in public projects and from new pull requests, with the rules frozen first ([decision](adr/0011-bug-fix-test-set.md), [protocol](bug-fix-test-protocol.md)). Except for the held-out result and the new-project check, the real-code figures above are from tuning windows, where rules were changed after seeing the results.

How often it finds something depends heavily on the codebase: some apps had a finding every few commits, while Bluesky's 30 pull requests and most of the new-project check's 100 had none.
