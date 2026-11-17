# SW-TASK-LIFETIME: labelling guideline

Drafted 17 November 2026 from the rule definition and the research behind it: SE-0304 (Structured concurrency), which allows implicit `self` in `Task {}` on purpose because most tasks finish, and the Swift Forums thread where Apple DTS says you only have to do the weak-self dance if the task can run indefinitely. Judgement calls the definition did not settle are marked **(draft)** for the owner to confirm.

## Provenance

TODO (owner): two or three sentences, in your own words, about a time you debugged this class of failure in production. No client, product or employer detail. Until this is written the rule has not passed the selection test.

## Anchoring convention

The line where the `Task` is created:

- `task = Task {`, `task = Task { [weak self] in`, or a bare `Task {` / `Task { [self] in` whose result is not stored;
- `Task.detached {` the same way.

Not the `for await` or `while` line, and not `deinit`. When the loop sits in a method the task calls, still anchor on the `Task` line.

## Report when

`self` is a class, actor or view model (not a SwiftUI `View` and not a struct). It creates a `Task` that it stores in a property, or starts in `init`, `viewDidLoad`, `start()` or a similar set-up method and lets run. The task body runs an unbounded loop: `for await` over `NotificationCenter.default.notifications(named:)`, an `AsyncStream` that nothing finishes, `$published.values`, `Timer.publish(...).autoconnect().values`, a socket or event stream, or `while true` / `while !Task.isCancelled` with a sleep. And:

1. The task holds `self` strongly for the loop: implicit `self` (allowed in `Task {}` since SE-0304), explicit `self.`, or a `[self]` capture list.
2. Broken fix: `[weak self]` followed by `guard let self else { return }` (or `if let self`, `guard let strongSelf = self`) before the loop. The rebinding is strong and lives for the whole loop, so `[weak self]` does nothing.
3. The task is cancelled only in `deinit`, or never. That is a broken fix in itself: `deinit` cannot run while the task holds `self`, so the object and the task live for the rest of the process. Every positive needs this clause; the coverage matrix names it where it is the visible safeguard.

## Acceptable look-alikes

1. `[weak self]` with `self` re-bound inside each iteration (`for await x in seq { guard let self else { return } ... }`). The strong reference lasts one iteration and the task ends once `self` is gone.
2. A SwiftUI `.task {}` modifier, even with an unbounded loop. SwiftUI cancels it when the view disappears.
3. A stored task that finishes: one network call, one load, then the body returns.
4. A loop cancelled from a lifecycle method that runs: `viewDidDisappear`, `viewWillDisappear`, `onDisappear`, a cancel on logout.
5. A bounded loop, such as `for photo in photos` over an array.
6. Implicit `self` in a one-shot, unstored `Task {}` (a button action that saves and returns). SE-0304 allows this on purpose.
7. A `stop()` that cancels the task, when the diff shows a caller of `stop()` on a real path. **(draft: when the caller is not visible in the diff, the labeller should not report; confirm)**
8. `async let` and task groups. They are structured and cannot outlive their scope. **(no case yet)**
9. A `Task` created in a struct. There is no class instance to keep alive. **(no case yet)**

## Coverage matrix

Development rows are written (AI-assisted, as the plan allows for the development set). Test rows are the owner's, in a private repository, written after the rule file is frozen (decision 15).

| Row | Clause or look-alike | Kind | Set | Composite | Planned cases | Written |
|---|---|---|---|---|---|---|
| R1 | 1 and 3, strong self in an unbounded loop (notifications, `$published.values`, AsyncStream, `while !Task.isCancelled` polling, unstored `Task { [self] in` in `viewDidLoad`) | positive | dev | no | 5 | 5 |
| R2 | 2 and 3, broken fix: `[weak self]` + `guard let self` before the loop (`for await`, `while true`) | positive | dev | no | 2 | 2 |
| R3 | 1 and 3, `Timer.publish(...).autoconnect().values`, cancelled only in `deinit` | positive | dev | yes, 6 files | 1 | 1 |
| L1 | look-alike 1, re-bound inside each iteration | lookalike | dev | no | 1 | 1 |
| L2 | look-alike 2, SwiftUI `.task` modifier | lookalike | dev | no | 1 | 1 |
| L3 | look-alike 3, stored one-shot fetch | lookalike | dev | no | 1 | 1 |
| L4 | look-alike 4, cancelled in `viewDidDisappear` | lookalike | dev | no | 1 | 1 |
| L5 | look-alike 5, bounded loop over an array | lookalike | dev | no | 1 | 1 |
| L6 | look-alike 6, implicit self in a one-shot `Task` | lookalike | dev | no | 1 | 1 |
| L7 | look-alike 7, `stop()` called from `viewWillDisappear` | lookalike | dev | no | 1 | 1 |
| L8 | look-alike 8, `async let` and task groups | lookalike | dev | no | 1 | 0 |
| L9 | look-alike 9, `Task` in a struct | lookalike | dev | no | 1 | 0 |
| T1 | clause 1 | positive | test | no | 3 | 0 |
| T2 | clause 2, broken fix | positive | test | yes | 3 | 0 |
| T3 | clause 3, cancelled only in `deinit` | positive | test | yes | 3 | 0 |
| T4 | look-alikes 1 to 9 | lookalike | test | no | 3 each | 0 |

About a third of test positives should sit in one file of a five-to-eight-file diff. Development and test cases are cut from different modules of the demo app.

## Timing

TODO (owner): minutes per case for the first ten test cases.
