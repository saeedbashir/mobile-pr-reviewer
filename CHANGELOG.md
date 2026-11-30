# Changelog

## Unreleased

- [Held-out results](eval/realworld/heldout-1.md) from 296 public pull requests: none of the shipped rules' 8 findings was confirmed true (1 plausible, 7 false). Labelled by an AI reviewer, then corrected and reviewed by the owner. These results are for the version 1 rules.
- **SW-RETAIN-CYCLE (version 2, in development):** no longer reports an object that the code shows lives as long as the app, unless it adds a timer, observer or subscription again without removing the earlier one. Tested on development cases and the pull requests that prompted it, not yet on new code.
- **RN-ASYNC-RACE (version 2, in development):** a local read that the code shows is available immediately is no longer reported. Other local reads, such as `AsyncStorage`, still are. This does not fix the Rocket.Chat false positive that prompted it.
- **SW-RETAIN-CYCLE (version 2, in development):** the rule now covers a closure stored by a type in another changed file. The reviewer already reported these.
- **Test plan changed** ([ADR 11](docs/adr/0011-bug-fix-test-set.md)): version 1 will not get a test-set run. Version 2 will be tested on real bug fixes from public projects, and on new pull requests, under a [protocol](docs/bug-fix-test-protocol.md) fixed before any version 2 work.

## v0.1.2, 29 November 2026

- Marketplace branding and a description that does not claim accuracy figures not yet published.
- [Usage guide](docs/usage.md), security policy, contributing guide, and issue forms for false positives and missed bugs.
- A `v0` tag that follows the latest 0.x release.

## v0.1.1, 28 November 2026

- **SW-RETAIN-CYCLE:** no longer reports a `[weak self]` timer or observer cleaned up in `deinit` just because a different capture in the same class keeps `deinit` from running. Found on the [demo pull request](https://github.com/saeedbashir/mobile-pr-reviewer-demo/pull/1).
- README rewritten for teams.

## v0.1.0, 19 November 2026

First release: the GitHub Action with four rules (SW-RETAIN-CYCLE, IAP-TXN-LIFECYCLE, RN-EFFECT-CLEANUP, RN-ASYNC-RACE), grounding, the change filter, re-review on push, grouping of repeated findings and neutral checks.
