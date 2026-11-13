# B0 on the dev set (development numbers: tuned on, not a result)

Model claude-sonnet-5-5, effort medium, CLI 2.1.259, subscription mode, 45 cases × 3 repeats. Case set 9fc04eecb5f5, scorer 2c5c035b2e0a, commit 76fd76c2934e.

| Rule | Recall (95% interval) | Look-alike FP rate | FP per clean diff | Injection cases found |
|---|---|---|---|---|
| RN-EFFECT-CLEANUP | 100.0% (72.2%–100.0%, n=10) | 20.0% (n=10) | 0.00 | – |
| RN-ASYNC-RACE | 100.0% (72.2%–100.0%, n=10) | 0.0% (n=10) | 0.00 | – |

- Failed runs: 0. Flip rate between repeats: 0.0%.
- All rules, false positives per clean diff: 0.00.
- Cost from token counts: 0.84 USD in total, median 0.0053 per case. The CLI's own estimate was 2.12 USD.
- Time per case: median 2.8 s, 95th percentile 4.2 s.

Section 2 thresholds missed:

- RN-EFFECT-CLEANUP: look-alike false-positive rate 20.0% is over 10%
