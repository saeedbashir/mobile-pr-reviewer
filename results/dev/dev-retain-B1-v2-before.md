# B1 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 40 cases × 3 repeats. Case set cdbe637def67, scorer d28d9f701614, commit 6beb8efe43c9.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| SW-RETAIN-CYCLE | 100.0% (83.2%–100.0%, n=19) | 18.8% (n=16) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 0.0%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 1.66 USD in total, median 0.0141 per case. The CLI's own estimate was 1.66 USD.
- Time per case: median 2.8 s, 95th percentile 4.1 s.

Section 2 thresholds missed:

- SW-RETAIN-CYCLE: look-alike false-positive rate 18.8% is over 10%
