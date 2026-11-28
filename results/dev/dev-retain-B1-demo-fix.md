# B1 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 33 cases × 1 repeats. Case set 07d5a876c026, scorer d28d9f701614, commit aadbb51652d2.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| SW-RETAIN-CYCLE | 100.0% (79.6%–100.0%, n=15) | 0.0% (n=13) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 0.0%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 0.44 USD in total, median 0.0124 per case. The CLI's own estimate was 0.44 USD.
- Time per case: median 2.4 s, 95th percentile 4.7 s.

No section 2 threshold missed.
