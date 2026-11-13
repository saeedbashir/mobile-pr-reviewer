# Milestone 1, step 7: audit of the B0 development run

13 November 2026. Run `dev-B0-1`: 45 development cases × 3 repeats, `claude-sonnet-5-5`, effort medium, subscription mode. Scores are in `B0-run1.md`.

## Scorer

- Every positive's matched finding was read for the first repeat. All 20 name the planted bug for the planted reason, so the construct matching credits the right thing.
- Nothing was dropped by grounding, nothing was filtered as pre-existing, and no finding was marked `other`.

## False positives

| Case | Rule fired | Runs | Reading |
|---|---|---|---|
| iap-txn-lifecycle/dev/l8-sk2-updates-correct | SW-RETAIN-CYCLE | 3 of 3 | A stored `Task` looping over `Transaction.updates`, capturing `self`. Plan section 3 leaves this to the deferred SW-TASK-LIFETIME rule. It is arguably a real defect, but not this rule's |
| iap-txn-lifecycle/dev/p3-sk2-finish-unverified | SW-RETAIN-CYCLE | 3 of 3 | The same pattern |
| sw-retain-cycle/dev/l6-elsewhere | SW-RETAIN-CYCLE | 1 of 3 | A closure handed to a type defined elsewhere. The model hedged: "if ShareService stores the completion handler" |

Two consequences for the rule file:

- It must name the stored-`Task` loop as out of scope.
- It must say that storage which cannot be seen is not assumed.

## Case difficulty: the main finding

**B0, with rule ids and one-line names and no criteria, found every planted bug: recall 100%, look-alike false-positive rate 3%.** These development cases are textbook examples. They are too easy to tell configurations apart, which is exactly the flaw this audit step exists to find before the test set is written.

The test set (the owner's) needs cases the model has to reason about. Examples:

- Ownership through a chain of properties.
- A safeguard present but ineffective: `[weak self]` on an outer closure that stores an inner strong one, or `finish()` on only some paths of a `switch`.
- A bug in a long file where most of the code is correct.
- Look-alikes that differ from a positive in one detail.

The real-code runs, on pull requests from real repositories, will show more than this set can.

## Anchoring convention

No change needed. The model's line ranges covered the anchor in every positive read. Where they started a line or two early, construct matching handled it.
