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

1. A closure stored in a property of `self` (or of an object `self` owns) that uses `self` with no `[weak self]` or `[unowned self]`. Assigning it to such a property shows that it is stored, even if the object's type is in a file that is not shown.
2. A Combine `sink` kept in `self`'s cancellables whose closure uses `self` strongly.
3. A method reference passed where a stored closure is expected, such as `.sink(receiveValue: self.handle)`.
4. A block observer on `NotificationCenter` that uses `self` strongly. It leaks whether or not the token is kept.
5. A repeating block `Timer` that uses `self` strongly, a target/selector `Timer`, or a `CADisplayLink` with `self` as target, and no invalidation path except `deinit`. That is a broken fix: `deinit` never runs. This holds whether or not `self` stores the timer: the run loop keeps a scheduled repeating timer alive, so a discarded `Timer.scheduledTimer(...)` result with no invalidation anywhere leaks too.
6. `assign(to:on: self)` kept in `self`'s cancellables.
7. A nested capture: an escaping closure that is stored (as in 1 or 2) and has no capture list, containing an inner closure with `[weak self]` or `[unowned self]`. The inner capture list makes the outer closure capture `self` strongly to supply it, so the cycle stands. Anchor on the line where the outer closure starts.
8. A block observer on `NotificationCenter` whose token is discarded (`_ = addObserver(forName:...)` or an unused result), even with `[weak self]`. The observer is never removed, so it stays registered for the life of the process and a new one is added each time the code runs (for example in `viewWillAppear`). Strictly a leak of observers, not a retain cycle; reported under this rule. **(draft)**

## Acceptable look-alikes

1. Non-escaping closures: `map`, `forEach`, `UIView.animate`.
2. One-shot closures: a single `DispatchQueue.main.async`, a data-task completion.
3. `self` that is a struct or enum, including SwiftUI views.
4. `[weak self]` or `[unowned self]` captures, including `guard let self` inside them.
5. `assign(to: &$published)`.
6. A closure passed to a type defined in another file, when none of the changed files shows that it is stored.
7. Strong delegate properties. Out of scope: ownership is in another file.
8. A stored `Task` with `for await`. That belongs to the deferred SW-TASK-LIFETIME rule.
9. A timer invalidated, or an observer removed, in `viewWillDisappear` or another real path, including a `stop()`-style method whose callers are not in the diff (assume they exist, as SW-TASK-LIFETIME does). **(draft)**
10. `[weak self]` on the outer stored closure, with a nested closure inside it that uses `self?` (the inner closure captures the outer's weak reference).
11. `assign(to:on: self)` on a publisher that completes, such as `Just` or a one-shot `dataTaskPublisher` with `replaceError`. `Subscribers.Assign` releases its object on completion. **(draft)**
12. A one-shot block observer that removes itself in its block, with `[weak self]` (`var token; token = addObserver(...) { [weak self] _ in ...; removeObserver(token) }`).
13. A selector-based `addObserver(self, selector:...)`. Since iOS 9 the center does not retain the observer. **(draft, unconfirmed: no case yet)**
14. A `[weak self]` timer invalidated in `deinit`, next to a different strong capture that stops `deinit` from running. Report only the strong capture. **(draft, from the demo pull request, 28 November 2026)**
15. An object that the code shows lives as long as the app: the app delegate, the instance held in a `static let` or global constant (with no other instance created), or a middleware or reducer of the app's single store. It does not cover a scene delegate, an object judged only by its name, or an observer, timer or subscription added by code that can run again without removing the earlier one. **(draft, version 2, from the held-out findings on Kickstarter and Firefox, 30 November 2026; the cases are new code)**
16. A closure passed to a type in another changed file that calls it at once, or calls it and then clears it, or that stores it on an object `self` does not keep. If the changed files show that the closure is kept and that `self` keeps the object that stores it, it is clause 1. **(draft, version 2, from the held-out finding on Kickstarter, 30 November 2026; the cases are new code)**
17. `self` used directly in the content closure of `UIHostingConfiguration`, which Apple declares non-escaping. A closure or `Binding` created inside it is kept by the view, so one that uses `self` strongly is still reported. **(draft, version 2, from tuning window 3 on Kickstarter, 30 November 2026; the cases are new code)**

## Coverage matrix

Development rows are written (AI-assisted, as the plan allows for the development set). Test rows are the owner's, in a private repository, written after the rule file is frozen (decision 15).

| Row | Clause or look-alike | Kind | Set | Composite | Cases |
|---|---|---|---|---|---|
| R1 | 1, handler property | positive | dev | 1 of 2 | 2 |
| R2 | 2, sink | positive | dev | 1 of 2 | 2 |
| R3 | 3, method reference | positive | dev | no | 1 |
| R4 | 4, observer | positive | dev | yes | 1 |
| R5 | 5, timer and display link (broken fix) | positive | dev | no | 3 |
| R5b | 5, repeating block timer not stored, strong self | positive | dev | no | 1 |
| R6 | 6, assign(to:on:) | positive | dev | no | 1 |
| R7 | 7, nested [weak self] only on the inner closure (NWPathMonitor handler; stored sink) | positive | dev | 1 of 2 | 2 |
| R8 | 8, block observer token discarded, weak self | positive | dev | no | 1 |
| L1-L9 | look-alikes 1 to 9 | lookalike | dev | no | 10 |
| L10 | look-alike 10, [weak self] on the outer closure with a nested closure | lookalike | dev | no | 1 |
| L11 | look-alike 11, assign(to:on: self) on a publisher that completes | lookalike | dev | no | 1 |
| L12 | look-alike 12, one-shot observer that removes itself in its block | lookalike | dev | no | 1 |
| L13 | look-alike 13, selector-based addObserver (unconfirmed) | lookalike | dev | no | 0 |
| L14 | look-alike 14, [weak self] timer next to an observer cycle | positive with look-alike | dev | no | 1 |
| L15 | look-alike 15, app delegate observer, shared instance, store middleware | lookalike | dev | no | 3 |
| R15 | limits of look-alike 15: repeated registration, scene delegate, per-screen manager, unknown lifetime | positive | dev | no | 4 |
| L16 | look-alike 16, another changed file: called at once, cleared, temporary owner | lookalike | dev | no | 3 |
| R16 | 1, another changed file stores the closure: owned view, table cell | positive | dev | no | 2 |
| L17 | look-alike 17, self used directly in UIHostingConfiguration's content closure | lookalike | dev | no | 1 |
| R17 | limits of look-alike 17: a stored closure and a binding inside it | positive | dev | no | 2 |
| T* | every clause and look-alike, at least 3 each | both | test | a third of positives | owner |

## Timing

TODO (owner): minutes per case for the first ten test cases.
