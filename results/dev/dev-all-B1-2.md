# B1 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 200 cases × 3 repeats. Case set efe10853b802, scorer 91f1a11c5aec, commit 876545361529.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| SW-RETAIN-CYCLE | 100.0% (78.5%–100.0%, n=14) | 0.0% (n=13) | 0.00 | – |
| IAP-TXN-LIFECYCLE | 100.0% (77.2%–100.0%, n=13) | 0.0% (n=13) | 0.00 | – |
| RN-EFFECT-CLEANUP | 100.0% (78.5%–100.0%, n=14) | 0.0% (n=11) | 0.00 | – |
| RN-ASYNC-RACE | 100.0% (77.2%–100.0%, n=13) | 0.0% (n=11) | 0.00 | – |
| SW-MAIN-THREAD | 100.0% (75.8%–100.0%, n=12) | 0.0% (n=8) | 0.00 | – |
| SW-TASK-LIFETIME | 100.0% (67.6%–100.0%, n=8) | 0.0% (n=7) | 0.00 | – |
| SW-SWIFTUI-OWNERSHIP | 100.0% (64.6%–100.0%, n=7) | 0.0% (n=8) | 0.00 | – |
| ERR-SWALLOWED | 100.0% (70.1%–100.0%, n=9) | 0.0% (n=10) | 0.00 | – |
| RN-SECRET-STORAGE | 100.0% (70.1%–100.0%, n=9) | 0.0% (n=11) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 0.5%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 20.30 USD in total, median 0.0356 per case. The CLI's own estimate was 20.30 USD.
- Time per case: median 2.7 s, 95th percentile 10.2 s.

No section 2 threshold missed.
