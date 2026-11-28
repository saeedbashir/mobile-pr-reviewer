# SW-TASK-LIFETIME

A `Task` that loops forever while holding `self` keeps `self` alive for the rest of the process. `deinit` never runs, so a cancel in `deinit` never happens, and the loop keeps doing work for a screen or model that is gone. Each new instance adds another loop.

## Report when

`self` is a class, actor or view model (not a SwiftUI `View`, not a struct). It creates a `Task` that it stores in a property, or starts in `init`, `viewDidLoad`, `start()` or a similar set-up method and lets run. The task's body runs an unbounded loop: `for await` over `NotificationCenter.default.notifications(named:)`, an `AsyncStream` that nothing finishes, `$published.values`, `Timer.publish(...).autoconnect().values`, a socket or event stream, or `while true` / `while !Task.isCancelled` with a sleep. And the task is cancelled only in `deinit`, or never. Then:

1. The task holds `self` strongly for the loop: implicit `self` (which `Task {}` allows), explicit `self.`, or a `[self]` capture list.
2. Broken fix: `[weak self]` followed by `guard let self else { return }`, `if let self` or `guard let strongSelf = self` before the loop. The rebound reference is strong and lasts for the whole loop, so `[weak self]` does nothing.

Anchor a finding on the line that creates the `Task` (`task = Task {`, `Task { [self] in`, `Task.detached {`), not on the loop.

## Do not report

- `[weak self]` with `self` rebound inside each iteration: `for await x in seq { guard let self else { return } ... }`. The strong reference lasts one iteration.
- A SwiftUI `.task {}` modifier, even with an unbounded loop. SwiftUI cancels it when the view disappears.
- A task that finishes: one request, one load, then the body returns.
- A bounded loop, such as `for photo in photos`.
- A loop cancelled from a lifecycle method that runs: `viewDidDisappear`, `viewWillDisappear`, `onDisappear`, logout, or a `stop()` or `cancel()` method that cancels the task. When the callers of that method are not in the diff, assume they exist and do not report.
- Implicit `self` in a one-shot `Task {}`, such as a button action that saves and returns. That is allowed on purpose.
- `async let` and task groups.
- A `Task` created in a struct.
- A stored closure, sink, observer or timer that captures `self`. That is SW-RETAIN-CYCLE.

## Severity

- high: the owner is created repeatedly (a view controller, a view model per screen or cell).
- medium: the owner is created a small, fixed number of times.

## Examples

Report: implicit `self` in a stored notification loop, cancelled only in `deinit`.

```swift
final class SessionRefresher {
    private var task: Task<Void, Never>?
    func start() {
        task = Task {
            for await _ in NotificationCenter.default.notifications(named: .tokenExpired) {
                await refresh()
            }
        }
    }
    deinit { task?.cancel() }
}
```

Report: `[weak self]` made strong before the loop.

```swift
task = Task { [weak self] in
    guard let self else { return }
    for await items in store.$items.values {
        self.render(items)
    }
}
```

Do not report: `self` rebound inside each iteration.

```swift
task = Task { [weak self, store] in
    for await items in store.$items.values {
        guard let self else { return }
        self.render(items)
    }
}
```

The task stops at the first element after `self` is gone.

## Provenance

**Why it matters.** A task that loops over notifications or an `AsyncStream` while holding `self` strongly keeps its owner alive for the rest of the process, so a cancel in `deinit` never runs. No compiler or linter reports it, and each new screen or model adds another loop.

**Sources.**

- [SE-0304, Structured concurrency](https://github.com/swiftlang/swift-evolution/blob/main/proposals/0304-structured-concurrency.md): Cancellation is explicit, by "calling `cancel()` on the task handle"; a task whose handle is unused still "run[s] to completion".
- [Swift Forums, Is weak self actually necessary in a Task closure?](https://forums.swift.org/t/is-weak-self-actually-necessary-in-a-task-closure/88555): Community discussion of when a task's capture of `self` matters.

**Known gaps.** A `stop()` or `cancel()` whose callers are not in the diff is assumed to be called. The rule cannot see how long the owner is expected to live, so a task in an object meant to live for the whole app may be reported; that is a severity question for the reviewer.
