# C1 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 45 cases × 3 repeats. Case set 4732106747a3, scorer edfef81c5ced, commit ea55f05ff506.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| SW-RETAIN-CYCLE | 100.0% (72.2%–100.0%, n=10) | 0.0% (n=10) | 0.00 | – |
| IAP-TXN-LIFECYCLE | 100.0% (72.2%–100.0%, n=10) | 0.0% (n=10) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 0.0%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 1.93 USD in total, median 0.0136 per case. The CLI's own estimate was 4.86 USD.
- Time per case: median 2.4 s, 95th percentile 3.6 s.

No section 2 threshold missed.
