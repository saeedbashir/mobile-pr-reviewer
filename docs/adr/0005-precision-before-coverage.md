# ADR 5: Precision before coverage, with thresholds set in advance

> **Draft** written from the plan and the evidence so far. The plan (section 8) says the owner writes every decision record: rewrite the argument and the rejected options in your own words before release.

Status: proposed (draft, 16 November 2026). Becomes accepted when the owner has rewritten it.

## Context

A review tool that teams mute is worse than none. Noise, not missed bugs, is what gets it switched off.

## Decision

- **Explicit criteria.** Each rule has written "report when" and "do not report" lists, and is tuned on development cases only. A rule that proves noisy is removed, not softened.
- **Thresholds fixed before any numbers.** They are in plan section 2:
  - real-world precision of 80%, with removal below 70% once there are at least 20 findings;
  - test-set recall of 60%;
  - a look-alike false-positive rate of 10%;
  - 0.1 false positives per clean diff.
- **One test-set miss switches a rule off by default.** Two misses remove it.
- **No real-world evidence, off by default.** A rule with fewer than 20 labelled real findings ships switched off. Today that is every rule, so the Action reviews nothing until rules are listed in its input.

## Why one miss does not remove a rule

On samples this small, the thresholds misfire. With 20 findings, a rule whose true precision is 80% is wrongly removed about 9% of the time. A good rule misses at least one of three thresholds about 21% of the time. Across five such rules, that is about a 70% chance of penalising one by chance; across the four version 1 rules, about 61%.

## Consequences

- **Every rule is off by default today.** Real-world yield is low (2 findings in 107 commits of private apps), so none has its 20 findings yet.
