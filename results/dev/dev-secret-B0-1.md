# B0 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 25 cases × 3 repeats. Case set 24e74833b5d9, scorer 163e8f94c1c8, commit 8847e9d2d627.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| RN-SECRET-STORAGE | 88.9% (56.5%–98.0%, n=9) | 3.0% (n=11) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 8.0%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 0.45 USD in total, median 0.0051 per case. The CLI's own estimate was 0.45 USD.
- Time per case: median 2.9 s, 95th percentile 4.6 s.

No section 2 threshold missed.
