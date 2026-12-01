# B1 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 136 cases × 3 repeats. Case set a47974c27e35, scorer d28d9f701614, commit 3c73990a5c4c.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| SW-RETAIN-CYCLE | 98.6% (83.3%–99.9%, n=23) | 0.0% (n=20) | 0.00 | – |
| IAP-TXN-LIFECYCLE | 100.0% (77.2%–100.0%, n=13) | 0.0% (n=13) | 0.00 | – |
| RN-EFFECT-CLEANUP | 100.0% (78.5%–100.0%, n=14) | 0.0% (n=11) | 0.00 | – |
| RN-ASYNC-RACE | 100.0% (83.2%–100.0%, n=19) | 0.0% (n=13) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 0.7%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 8.79 USD in total, median 0.0213 per case. The CLI's own estimate was 8.79 USD.
- Time per case: median 3.9 s, 95th percentile 6.2 s.

No section 2 threshold missed.
