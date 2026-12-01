# Changelog

## v0.1.3, 1 December 2026

- **Fixed: v0.1.2 could not be used at all.** GitHub could not read its `action.yml`, because the description had a colon and no quotes. Every job stopped before the review, including jobs on `@v0`, which pointed to v0.1.2. No review ran. CI now has GitHub load the Action, and a test reads the file.
- [Held-out results](eval/realworld/heldout-1.md) from 296 public pull requests: none of the shipped rules' 8 findings was confirmed true (1 plausible, 7 false). Labelled by an AI reviewer, then corrected and reviewed by the owner. These results are for the version 1 rules.
- **Rules:** the same as v0.1.2. Version 2 changes to SW-RETAIN-CYCLE and RN-ASYNC-RACE were tried on `main` and taken out again before any release. They fixed some false alarms, but one real leak was caught less often and a new false alarm appeared ([results](results/dev/README.md)). *Correction, 1 December 2026, after the release: more runs show that version 1 also misses that leak often, so the evidence that version 2 caught it less often is weak ([details](results/dev/README.md)).*
- **Action:** the code that picks which files a review reads is now shared with the evaluation tools. It is meant to pick the same files as before.
- README and project status now report the held-out results and describe the project as experimental.
- Development tools updated (ESLint and typescript-eslint). The Action's own packages are unchanged.
- **Test plan changed** ([ADR 11](docs/adr/0011-bug-fix-test-set.md)): version 1 will not get a test-set run. Version 2 will be tested on real bug fixes from public projects, and on new pull requests, under a [protocol](docs/bug-fix-test-protocol.md) fixed before any version 2 work.

## v0.1.2, 29 November 2026

**Do not use this version: GitHub cannot load it** (see above).

- Marketplace branding and a description that does not claim accuracy figures not yet published.
- [Usage guide](docs/usage.md), security policy, contributing guide, and issue forms for false positives and missed bugs.
- A `v0` tag that follows the latest 0.x release.

## v0.1.1, 28 November 2026

- **SW-RETAIN-CYCLE:** no longer reports a `[weak self]` timer or observer cleaned up in `deinit` just because a different capture in the same class keeps `deinit` from running. Found on the [demo pull request](https://github.com/saeedbashir/mobile-pr-reviewer-demo/pull/1).
- README rewritten for teams.

## v0.1.0, 19 November 2026

First release: the GitHub Action with four rules (SW-RETAIN-CYCLE, IAP-TXN-LIFECYCLE, RN-EFFECT-CLEANUP, RN-ASYNC-RACE), grounding, the change filter, re-review on push, grouping of repeated findings and neutral checks.
