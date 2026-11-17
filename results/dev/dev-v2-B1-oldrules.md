# B1 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 112 cases × 3 repeats. Case set 4a00bc1ed546, scorer 163e8f94c1c8, commit 1cf48abdab6a.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| SW-RETAIN-CYCLE | 81.0% (54.9%–93.7%, n=14) | 7.7% (n=13) | 0.00 | – |
| IAP-TXN-LIFECYCLE | 87.2% (60.6%–96.8%, n=13) | 7.7% (n=13) | 0.00 | – |
| RN-EFFECT-CLEANUP | 73.8% (47.6%–89.7%, n=14) | 0.0% (n=11) | 0.00 | – |
| RN-ASYNC-RACE | 100.0% (77.2%–100.0%, n=13) | 0.0% (n=11) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 2.7%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 4.73 USD in total, median 0.0138 per case. The CLI's own estimate was 4.73 USD.
- Time per case: median 2.4 s, 95th percentile 4.2 s.

No section 2 threshold missed.
