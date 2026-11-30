# B1 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 130 cases × 3 repeats. Case set eb2746e0be74, scorer d28d9f701614, commit 2c7b666dd35d.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| SW-RETAIN-CYCLE | 100.0% (84.5%–100.0%, n=21) | 0.0% (n=19) | 0.00 | – |
| IAP-TXN-LIFECYCLE | 100.0% (77.2%–100.0%, n=13) | 0.0% (n=13) | 0.00 | – |
| RN-EFFECT-CLEANUP | 100.0% (78.5%–100.0%, n=14) | 0.0% (n=11) | 0.00 | – |
| RN-ASYNC-RACE | 100.0% (81.6%–100.0%, n=17) | 0.0% (n=12) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 0.0%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 8.26 USD in total, median 0.0212 per case. The CLI's own estimate was 8.26 USD.
- Time per case: median 2.9 s, 95th percentile 4.6 s.

No section 2 threshold missed.
