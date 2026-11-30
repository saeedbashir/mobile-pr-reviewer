# B1 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 40 cases × 3 repeats. Case set cdbe637def67, scorer d28d9f701614, commit 6beb8efe43c9.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| SW-RETAIN-CYCLE | 100.0% (83.2%–100.0%, n=19) | 0.0% (n=16) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 0.0%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 1.79 USD in total, median 0.0143 per case. The CLI's own estimate was 1.79 USD.
- Time per case: median 3.2 s, 95th percentile 6.0 s.

No section 2 threshold missed.
