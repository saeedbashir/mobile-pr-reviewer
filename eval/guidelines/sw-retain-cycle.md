# SW-RETAIN-CYCLE: labelling guideline

Drafted 13 November 2026 from plan section 3, which the owner approved. Judgement calls the plan did not settle are marked **(draft)** for the owner to confirm.

## Provenance

TODO (owner): two or three sentences, in your own words, about a time you debugged this class of failure in production. No client, product or employer detail. Until this is written the rule has not passed the selection test.

## Anchoring convention

The line that creates the strong capture:

- the line where the stored closure, sink, observer block or timer starts;
- for a method reference, the line that passes `self.method`;
- for `assign(to:on:)`, the line with `assign`.

## Report when

`self` is a class instance, captured strongly by something that outlives the call and that `self` keeps:

1. A closure stored in a property of `self` (or of an object `self` owns) that uses `self` with no `[weak self]` or `[unowned self]`.
2. A Combine `sink` kept in `self`'s cancellables whose closure uses `self` strongly.
3. A method reference passed where a stored closure is expected, such as `.sink(receiveValue: self.handle)`.
4. A block observer on `NotificationCenter` that uses `self` strongly. It leaks whether or not the token is kept.
5. A repeating block `Timer`, a target/selector `Timer`, or a `CADisplayLink` with `self` as target, and no invalidation path except `deinit`. That is a broken fix: `deinit` never runs.
6. `assign(to:on: self)` kept in `self`'s cancellables.

## Acceptable look-alikes

1. Non-escaping closures: `map`, `forEach`, `UIView.animate`.
2. One-shot closures: a single `DispatchQueue.main.async`, a data-task completion.
3. `self` that is a struct or enum, including SwiftUI views.
4. `[weak self]` or `[unowned self]` captures, including `guard let self` inside them.
5. `assign(to: &$published)`.
6. A closure passed to a type defined in another file, when nothing shows that it is stored.
7. Strong delegate properties. Out of scope: ownership is in another file.
8. A stored `Task` with `for await`. That belongs to the deferred SW-TASK-LIFETIME rule.
9. A timer invalidated in `viewWillDisappear` or another real path. **(draft)**

## Coverage matrix

Development rows are written (AI-assisted, as the plan allows for the development set). Test rows are the owner's, in a private repository, written after the rule file is frozen (decision 15).

| Row | Clause or look-alike | Kind | Set | Composite | Cases |
|---|---|---|---|---|---|
| R1 | 1, handler property | positive | dev | 1 of 2 | 2 |
| R2 | 2, sink | positive | dev | 1 of 2 | 2 |
| R3 | 3, method reference | positive | dev | no | 1 |
| R4 | 4, observer | positive | dev | yes | 1 |
| R5 | 5, timer and display link (broken fix) | positive | dev | no | 3 |
| R6 | 6, assign(to:on:) | positive | dev | no | 1 |
| L1-L9 | look-alikes 1 to 9 | lookalike | dev | no | 10 |
| T* | every clause and look-alike, at least 3 each | both | test | a third of positives | owner |

## Timing

TODO (owner): minutes per case for the first ten test cases.
