# Development runs

Every development run, rescored on 13 November 2026 with the scoring code at the commit that adds this file (`eval:score --force`). Each file's header names the commit the run itself used. **These are development numbers: the rules were written and tuned against these cases.** They are not results.

| File | Rules | Configuration | Status |
|---|---|---|---|
| dev-B0-1 | SW-RETAIN-CYCLE, IAP-TXN-LIFECYCLE | B0 | Current. Audited in `audit-1.md`. `B0-run1.md` is the same run as first scored |
| dev-B1-1 | same | B1 | Current |
| dev-C1-1 | same | C1 | Current |
| dev-C2-1 | same | C2 | Current |
| dev-B1V-1 | same | B1V | **Superseded.** The verifier's evidence check rejected true positives that quoted two places in the file; recall fell to about 90%. Fixed, then rerun as dev-B1V-2 |
| dev-B1V-2 | same | B1V | Current |
| dev-C3-1 | same | C3 | **Superseded**, for the same reason |
| dev-C3-2 | same | C3 | Superseded by dev-C3-3, after the purchase rule gained the restore look-alike |
| dev-C3-3 | same | C3 | Current |
| dev-rn-B0-1 | RN-EFFECT-CLEANUP, RN-ASYNC-RACE | B0 | Current |
| dev-rn-B1-1 | same | B1 | Current |
| dev-rn-C3-1 | same | C3 | Current |

**Not run:** C1, B1V and C2 on the two React Native rules.

**Summary of the current runs:** every configuration found every planted bug, and the written criteria removed B0's look-alike false positives. The cases are too easy to separate configurations; see `audit-1.md`.
