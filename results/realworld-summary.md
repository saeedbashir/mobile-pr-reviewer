# Real-code testing, first round

13 November 2026. Counts only. The apps are private, so no names, paths, code or descriptions of their implementation appear here (plan section 6, decision 16). The findings and their labels are kept outside this repository.

**These are not the plan's tier B results.**

- The commits are from private apps, not the public codebases tier B names.
- Every finding was labelled by one AI reviewer, unblinded. The plan requires a second, human labeller.
- These commits were used to tune a rule, so they are now the tuning window and cannot be the report window.

They answer two narrower questions: does the pipeline work on real code, and how noisy is it there?

## Setup

- **Configuration:** C3, the per-file pass plus the independent verifier.
- **Model and access:** `claude-sonnet-5-5`, effort medium, CLI 2.1.259, subscription mode.
- **Rules:** SW-RETAIN-CYCLE, IAP-TXN-LIFECYCLE, RN-EFFECT-CLEANUP and RN-ASYNC-RACE.
- **What was reviewed:** each commit's diff against its first parent, as if it were a pull request.
- **Read-only:** nothing in any reviewed repository was changed.
- **Truncation:** files beyond 40 per commit or 400,000 characters were dropped. That happened in 9 of the 17 purchase commits and in 1 commit of each of the three other React Native runs (none in the iOS run), so those commits were reviewed only in part.

## Real commits

| App | Kind | Commits | Files reviewed | Posted | Labelled true | Labelled arguable or false | Rejected by the verifier |
|---|---|---|---|---|---|---|---|
| A | iOS, Swift | 30 | 169 | 0 | 0 | 0 | 0 |
| B | React Native with purchase code, purchase commits only | 17 | 364 | 1 | 0 | 1 | 1 |
| B | React Native with Swift, recent commits | 20 | 127 | 1 | 1 | 0 | 0 |
| C | React Native | 20 | 204 | 0 | 0 | 0 | 1 |
| D | React Native (the owner's own app) | 20 | 86 | 0 | 0 | 0 | 0 |
| **Total** | | **107** | **950** | **2** | **1** | **1** | **2** |

- **The true finding is an old bug, not a new one.** It is a SW-RETAIN-CYCLE, correct, but the code was already there. The commit (a merge) changed one line inside the construct that holds it, so the change filter attributed it to that commit. This is the stated cost of the change filter (plan section 4, ADR 8): an old bug in a construct the pull request touched is reported. It should be counted under that heading, not as a bug caught when it was introduced. The 10 later commits that touched the same file did not change that construct, and correctly treated it as pre-existing.
- **The arguable finding** was an IAP-TXN-LIFECYCLE. The rule's look-alike list was extended, and the rerun no longer flags it.
- **The verifier rejected two candidates** that the per-file pass raised. The labeller agreed with both rejections.
- **Yield is very low:** 2 posted findings in 107 commits, and neither was a bug introduced by the commit reviewed. The plan's threshold of 20 real findings per rule would need thousands of commits at this rate. That matches the yield spike on the public Swift candidate, and is the main open problem for tier B.

## Bugs injected into real files

Tier B2, recall on real code. 24 bugs were injected into real files from two of the apps; the injected copies were kept outside both repositories.

| Shape | Cases | B0 (names only) | B1 | C3 | Other findings in those files |
|---|---|---|---|---|---|
| Retain cycle: stored closure, block observer, repeating timer (Swift) | 12 | 12 | 12 | 12 | 0 |
| Repeating interval with no cleanup, inside a real `useEffect` (React Native) | 12 | not run | 12 | 12 | 0 |

**The injected bugs are blatant and templated:** four shapes, with obviously named properties. B0, which has no rule criteria, found all 12 Swift ones too; it was not run on the React Native ones. They show that the pipeline finds bugs in real, long files with surrounding noise. They do not show that it catches subtle bugs, and they do not separate the configurations.

## Cost

Token-priced cost for the five real-commit runs was about 30 USD at published prices. The CLI's own estimate was higher and is unreliable for this model; see ADR 2.

# Real-code testing, second round

17 November 2026. The same four private apps (the first round's fifth app was not re-run). The four version 1 rules as corrected against current documentation, plus four candidate rules (SW-MAIN-THREAD, SW-TASK-LIFETIME, SW-SWIFTUI-OWNERSHIP, ERR-SWALLOWED). Counts only, as above. Same caveats: one AI labeller, unblinded, and these commits are now tuning-window commits.

- **Configuration:** B1, one call per commit with the rule criteria. B1 caught the round-1 true finding that C3 missed, and C3's per-file pass cannot see evidence in another file.
- **Commits:** the latest 30 code commits of each app (one failed to review), so the windows overlap round 1 only in part.

| App | Kind | Commits | Posted | Distinct | Labelled true | Labelled plausible | Labelled false |
|---|---|---|---|---|---|---|---|
| A | iOS, Swift | 30 | 1 | 1 | 1 | 0 | 0 |
| B | React Native with Swift | 30 | 18 | 15 | 15 | 0 | 0 |
| C | React Native | 30 | 7 | 7 | 3 | 4 | 0 |
| D | React Native (the owner's own app) | 29 | 4 | 4 | 4 | 0 | 0 |
| **Total** | | **119** | **30** | **27** | **23** | **4** | **0** |

Distinct findings by rule: ERR-SWALLOWED 19, RN-ASYNC-RACE 5, SW-MAIN-THREAD 2, SW-RETAIN-CYCLE 1. No findings for the purchase, effect-cleanup, task-lifetime or SwiftUI-ownership rules.

**What it shows.** Round 1 posted 2 findings in 107 commits. Round 2 posted 27 distinct in 119, with no false ones by this labeller. The two rounds differ in two ways at once, so this is not a controlled comparison: the rule set (4 rules, then 8) and the configuration (C3 with its verifier, then B1 without one). By rule, the version 1 rules gave 6 of the 27 (5 RN-ASYNC-RACE, 1 SW-RETAIN-CYCLE) and the candidates 21 (19 ERR-SWALLOWED, 2 SW-MAIN-THREAD). So most of the gain is one new rule, and B1's missing verifier may account for some of the rest.

**Tuning note.** 12 of app B's findings are one pattern (an unchecked `try?` on a database save) repeated across files and commits. Each is true, but a team would want the pattern raised once with a list, not a dozen comments. Grouping repeated same-rule findings is a candidate change before ERR-SWALLOWED ships. "Plausible" findings depend on context a reviewer of one diff lacks, such as a global error handler for mutations.

Cost from token counts: about 19.40 USD at API prices, run on a subscription.
