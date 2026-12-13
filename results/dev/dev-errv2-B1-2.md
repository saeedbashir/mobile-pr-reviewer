# B1 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.341, subscription mode, 33 cases × 3 repeats. Case set b922839a80db, scorer d53632116229, commit 5dd39c0e5eb3.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| ERR-SWALLOWED | 100.0% (72.2%–100.0%, n=10) | 0.0% (n=13) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 0.0%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 1.31 USD in total, median 0.0127 per case. The CLI's own estimate was 1.31 USD.
- Time per case: median 1.3 s, 95th percentile 2.7 s.

No section 2 threshold missed.
