# B1 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 76 cases × 3 repeats. Case set 629ff9412382, scorer 163e8f94c1c8, commit 7161c7c61941.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| SW-MAIN-THREAD | 100.0% (75.8%–100.0%, n=12) | 0.0% (n=8) | 0.00 | – |
| SW-TASK-LIFETIME | 95.8% (62.2%–99.7%, n=8) | 0.0% (n=7) | 0.00 | – |
| SW-SWIFTUI-OWNERSHIP | 100.0% (61.0%–100.0%, n=6) | 0.0% (n=7) | 0.00 | – |
| ERR-SWALLOWED | 100.0% (70.1%–100.0%, n=9) | 0.0% (n=10) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 1.3%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 5.16 USD in total, median 0.0222 per case. The CLI's own estimate was 5.16 USD.
- Time per case: median 2.4 s, 95th percentile 12.5 s.

No section 2 threshold missed.
