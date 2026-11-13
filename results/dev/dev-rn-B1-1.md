# B1 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 45 cases × 3 repeats. Case set 9fc04eecb5f5, scorer 2c5c035b2e0a, commit 8e02a63fe762.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| RN-EFFECT-CLEANUP | 100.0% (72.2%–100.0%, n=10) | 0.0% (n=10) | 0.00 | – |
| RN-ASYNC-RACE | 100.0% (72.2%–100.0%, n=10) | 0.0% (n=10) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 0.0%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 1.36 USD in total, median 0.0088 per case. The CLI's own estimate was 3.44 USD.
- Time per case: median 2.5 s, 95th percentile 3.9 s.

No section 2 threshold missed.
