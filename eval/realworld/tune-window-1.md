# Tuning window, first round on public code

15 and 16 November 2026. Pull requests merged before 1 May 2026, so the newer ones stay unseen for the report window (plan section 7). The two configurations are B1 (the shipped default) and C3 (per file, with the verifier), both using `claude-sonnet-5-5`, version 1 rules only, at merged heads.

**Labels are by one AI reviewer, unblinded.** Under the plan these are tuning numbers, never published precision.

| Codebase | Configuration | Pull requests | Reviewed | Failed | Truncated | Posted (distinct) | Labelled true |
|---|---|---|---|---|---|---|---|
| openedx/openedx-app-ios | B1 | 33 | 29 | 4 (GitHub network resets) | 8 | 3 (1) | 1 |
| openedx/openedx-app-ios | C3 | 33 | 18 | 15: 13 partial, 1 timeout, 1 network | 11 | 2 (1), plus 1 pre-existing | 1 |
| bluesky-social/social-app | B1 | 30 | 30 | 0 | 1 | 0 | – |
| bluesky-social/social-app | C3 | 30 | 30 | 0 | 1 | 0 | – |

**The one distinct finding.** SW-RETAIN-CYCLE in `OpenEdX/View/MainScreenViewModel.swift`, at about line 65, in pull requests #552, #558 and #560 (B1) and #558 and #560 (C3).

- **Why it is true:** a Combine `sink` in the initialiser uses `self` strongly, inside a `Task`, and the subscription is stored in `self.cancellables`.
- **What is not established:** whether these pull requests introduced it or only touched the code around it.
- **How it should count:** as one finding, by fingerprint across pull requests (plan section 7).

**C3's failures on Open edX** were calls that started and never returned a result, alongside the GitHub network resets seen throughout the session. They are counted as failed, not as clean, so C3's coverage there is 18 of 33.

**Bluesky's older window found nothing either.** That matches its recent-window spike: 0 findings in 57 pull requests across the two windows.

## What this adds

- **Over 63 public pull requests in the tuning window:** one distinct true finding, and no false positives in either configuration.
- **Agreement:** B1 and C3 agreed on that finding wherever both reviewed the pull request.
- **Yield:** still far below the 20 labelled findings per rule that plan section 2 requires before a rule ships switched on.
