# C3 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 76 cases × 3 repeats. Case set 629ff9412382, scorer 163e8f94c1c8, commit 7161c7c61941.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| SW-MAIN-THREAD | 91.7% (64.6%–98.5%, n=12) | 0.0% (n=8) | 0.00 | – |
| SW-TASK-LIFETIME | 95.8% (62.2%–99.7%, n=8) | 4.8% (n=7) | 0.00 | – |
| SW-SWIFTUI-OWNERSHIP | 83.3% (43.6%–97.0%, n=6) | 0.0% (n=7) | 0.00 | – |
| ERR-SWALLOWED | 100.0% (70.1%–100.0%, n=9) | 0.0% (n=10) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 2.6%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 8.60 USD in total, median 0.0259 per case. The CLI's own estimate was 8.60 USD.
- Time per case: median 2.6 s, 95th percentile 14.1 s.

No section 2 threshold missed.
