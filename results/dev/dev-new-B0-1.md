# B0 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 76 cases × 3 repeats. Case set 4265aa6d773f, scorer 163e8f94c1c8, commit 5303ddb6a592.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| SW-MAIN-THREAD | 100.0% (75.8%–100.0%, n=12) | 0.0% (n=8) | 0.00 | – |
| SW-TASK-LIFETIME | 100.0% (67.6%–100.0%, n=8) | 14.3% (n=7) | 0.00 | – |
| SW-SWIFTUI-OWNERSHIP | 94.4% (54.6%–99.6%, n=6) | 0.0% (n=7) | 0.00 | – |
| ERR-SWALLOWED | 100.0% (70.1%–100.0%, n=9) | 0.0% (n=10) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 7.9%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 1.76 USD in total, median 0.0076 per case. The CLI's own estimate was 1.76 USD.
- Time per case: median 3.1 s, 95th percentile 5.6 s.

Section 2 thresholds missed:

- SW-TASK-LIFETIME: look-alike false-positive rate 14.3% is over 10%
