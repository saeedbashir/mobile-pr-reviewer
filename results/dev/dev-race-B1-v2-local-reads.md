# B1 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 34 cases × 3 repeats. Case set c1b8038abe02, scorer d28d9f701614, commit dd67f2927fa1.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| RN-ASYNC-RACE | 100.0% (81.6%–100.0%, n=17) | 0.0% (n=12) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 0.0%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 1.02 USD in total, median 0.0106 per case. The CLI's own estimate was 1.02 USD.
- Time per case: median 3.6 s, 95th percentile 4.9 s.

No section 2 threshold missed.
