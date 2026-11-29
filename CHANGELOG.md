# Changelog

## v0.1.2, 29 November 2026

- Marketplace branding and a description that does not claim accuracy figures not yet published.
- [Usage guide](docs/usage.md), security policy, contributing guide, and issue forms for false positives and missed bugs.
- A `v0` tag that follows the latest 0.x release.

## v0.1.1, 28 November 2026

- **SW-RETAIN-CYCLE:** no longer reports a `[weak self]` timer or observer cleaned up in `deinit` just because a different capture in the same class keeps `deinit` from running. Found on the [demo pull request](https://github.com/saeedbashir/mobile-pr-reviewer-demo/pull/1).
- README rewritten for teams.

## v0.1.0, 19 November 2026

First release: the GitHub Action with four rules (SW-RETAIN-CYCLE, IAP-TXN-LIFECYCLE, RN-EFFECT-CLEANUP, RN-ASYNC-RACE), grounding, the change filter, re-review on push, grouping of repeated findings and neutral checks.
