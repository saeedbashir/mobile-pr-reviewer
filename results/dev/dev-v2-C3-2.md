# C3 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 112 cases × 3 repeats. Case set 4a00bc1ed546, scorer 163e8f94c1c8, commit 7161c7c61941.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| SW-RETAIN-CYCLE | 100.0% (78.5%–100.0%, n=14) | 0.0% (n=13) | 0.00 | – |
| IAP-TXN-LIFECYCLE | 100.0% (77.2%–100.0%, n=13) | 0.0% (n=13) | 0.00 | – |
| RN-EFFECT-CLEANUP | 100.0% (78.5%–100.0%, n=14) | 0.0% (n=11) | 0.00 | – |
| RN-ASYNC-RACE | 100.0% (77.2%–100.0%, n=13) | 0.0% (n=11) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 0.0%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 12.46 USD in total, median 0.0224 per case. The CLI's own estimate was 12.46 USD.
- Time per case: median 4.8 s, 95th percentile 13.5 s.

No section 2 threshold missed.
