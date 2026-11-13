# Real-code testing, first round

13 November 2026. Counts only. The apps are private, so no names, paths or code appear here (plan section 6, decision 16). The full findings and their labels are kept outside this repository.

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

## Real commits

| App | Kind | Commits | Files reviewed | Posted | Labelled true | Labelled arguable or false | Rejected by the verifier |
|---|---|---|---|---|---|---|---|
| A | iOS, Swift | 30 | 169 | 0 | 0 | 0 | 0 |
| B | React Native with purchase code, purchase commits only | 17 | 364 | 1 | 0 | 1 | 1 |
| B | React Native with Swift, recent commits | 20 | 127 | 1 | 1 | 0 | 0 |
| C | React Native | 20 | 204 | 0 | 0 | 0 | 1 |
| D | React Native (the owner's own app) | 20 | 86 | 0 | 0 | 0 | 0 |
| **Total** | | **107** | **950** | **2** | **1** | **1** | **2** |

- **The true finding** is a subtle retain cycle. `[weak self]` sits only on an inner closure, so the stored outer closure captures `self` strongly. It was posted once, in the commit that introduced it, and correctly treated as pre-existing in the 10 later commits that touched the same file.
- **The arguable finding** flagged a restore flow that applies an entitlement from already-owned purchases. The purchase rule now names that as a look-alike, and the rerun no longer flags it.
- **The verifier rejected two candidates** that the per-file pass raised. The labeller agreed with both rejections.
- **Yield is very low:** 2 posted findings in 107 commits. The plan's threshold of 20 real findings per rule would need thousands of commits at this rate. That matches the yield spike on the public Swift candidate, and is the main open problem for tier B.

## Bugs injected into real files

Tier B2, recall on real code. 24 bugs were injected into real files from two of the apps; the injected copies were kept outside both repositories.

| Shape | Cases | B0 | B1 | C3 | Extra findings in those files |
|---|---|---|---|---|---|
| Retain cycle: stored closure, block observer, repeating timer (Swift) | 12 | 12 | 12 | 12 | 0 |
| Repeating interval with no cleanup, inside a real `useEffect` (React Native) | 12 | not run | 12 | 12 | 0 |

**The injected bugs are blatant.** They show that the pipeline finds bugs in real, long files with surrounding noise. They do not show that it catches subtle ones. The one subtle real bug it found is in the table above.

## Cost

Token-priced cost for the five real-commit runs was about 30 USD at published prices. The CLI's own estimate was higher and is unreliable for this model; see ADR 2.
