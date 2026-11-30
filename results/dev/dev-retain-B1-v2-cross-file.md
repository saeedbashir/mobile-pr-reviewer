# B1 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 45 cases × 3 repeats. Case set e2c2555f9d5c, scorer d28d9f701614, commit dd67f2927fa1.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| SW-RETAIN-CYCLE | 100.0% (84.5%–100.0%, n=21) | 0.0% (n=19) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 0.0%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 2.11 USD in total, median 0.0157 per case. The CLI's own estimate was 2.11 USD.
- Time per case: median 3.5 s, 95th percentile 13.2 s.

No section 2 threshold missed.
