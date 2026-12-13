# B1 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.341, subscription mode, 33 cases × 3 repeats. Case set b922839a80db, scorer d53632116229, commit 5dd39c0e5eb3.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| ERR-SWALLOWED | 90.0% (59.6%–98.2%, n=10) | 0.0% (n=13) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 0.0%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 1.28 USD in total, median 0.0124 per case. The CLI's own estimate was 1.28 USD.
- Time per case: median 1.3 s, 95th percentile 2.8 s.

No section 2 threshold missed.

Note: superseded by dev-errv2-B1-2. The one miss, `r7-empty-catch-handler-purchase` (0 of 3), was skipped by design under the first narrowed text (nothing on screen changes after a failed purchase); the rule then gained an exception for purchases, restores and payments.
