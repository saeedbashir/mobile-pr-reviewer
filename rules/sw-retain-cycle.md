# SW-RETAIN-CYCLE

An object keeps something that strongly captures the object itself, so neither is ever released. Memory grows, observers fire on screens the user has left, and work runs twice.

## Report when

`self` is a class instance, and something that outlives the current call captures `self` strongly. That something is kept either by `self` (directly or through objects it owns), or by a system registry that `self` cannot release from `deinit`: the run loop for a timer or display link, or NotificationCenter for a block observer.

1. A closure stored in a property of `self`, or of an object `self` owns, that uses `self` (explicitly or implicitly) with no `[weak self]` or `[unowned self]` capture. Assigning a closure to a property of such an object, as in `player.onFinish = { ... }`, shows that it is stored, even if that object's type is in a file you cannot see. When the closure is passed to a method instead, the code that stores it may be in another changed file. In that case, the changed files must show both that the closure is stored and kept, and that `self` keeps the object that stores it, directly or through objects it owns, such as a cell in its table or collection view.
2. A Combine `sink` whose subscription `self` keeps (in its cancellables or a property) and whose closure uses `self` strongly.
3. A method reference passed where a stored closure is expected, such as `.sink(receiveValue: self.handle)`. It captures `self` strongly with no closure in sight.
4. A block-based `NotificationCenter` observer whose closure uses `self` strongly. NotificationCenter holds the block until the observer is removed, so it leaks whether or not the token is kept, and a removal in `deinit` never runs.
5. A repeating block `Timer` whose block uses `self` strongly, a target/selector `Timer`, or a `CADisplayLink` with `self` as target, with no invalidation path except `deinit`, whether or not `self` stores the timer. The run loop keeps a scheduled timer until `invalidate()`, and the timer keeps its block or target, so `deinit` never runs.
6. `assign(to:on: self)` whose `AnyCancellable` `self` keeps. The subscriber holds `self` until the publisher completes, so this is a cycle unless the code shows the publisher completes. Treat `@Published`, `NotificationCenter.publisher`, `Timer.publish`, subjects, and publishers passed in from elsewhere as never completing.
7. Nested capture: an escaping closure stored by `self` or by an object `self` owns (a handler property, `NWPathMonitor.pathUpdateHandler`, a stored `sink`) that has no capture list for `self`, and that contains a nested closure capturing `[weak self]` or `[unowned self]`. To hand `self` to the inner closure, the outer closure captures it strongly, so the inner `[weak self]` does not break the cycle.
8. A block-based `NotificationCenter` observer whose returned token is discarded (unused, or assigned to `_`), even with `[weak self]`. The registration can never be removed and keeps firing, and a new one is added each time the code runs. An object that lives as long as the app and registers only once is not reported (see "Do not report"). Severity medium at most.

Anchor a finding on the line where the stored closure, sink, observer block or timer starts. For clause 7, that is the outer closure. For a method reference, the line that passes it; for `assign(to:on:)`, the line with `assign`.

## Do not report

- Non-escaping closures: `map`, `filter`, `forEach`, `sorted`, `UIView.animate`, `withAnimation`.
- The content closure of `UIHostingConfiguration { ... }`. Apple declares it non-escaping: it builds the view once and is not kept, so using `self` directly in it, such as `progress: self.progress`, is not a capture. This covers only that closure. The view keeps any closure or `Binding` created inside it, so report one that uses `self` strongly as usual, on the line where that closure or binding starts.
- One-shot closures that are released after they run: a single `DispatchQueue.main.async`, a `URLSession` data-task completion.
- `self` that is a struct or enum, including every SwiftUI `View`.
- Closures that capture `[weak self]` or `[unowned self]` in the outermost escaping closure, including ones that rebind with `guard let self`. A `[weak self]` that appears only on a nested closure does not count (clause 7).
- `assign(to: &$published)`, which does not retain `self`.
- `assign(to:on: self)` on a publisher the code shows completes, such as `Just`, `Future`, or a single `dataTaskPublisher` request. The subscriber releases `self` when it completes.
- A one-shot NotificationCenter observer that removes itself inside its block.
- A selector-based `addObserver(_:selector:name:object:)`, which does not retain the observer.
- A closure passed to a type defined in another file when none of the changed files shows that type storing it. Do not assume storage you cannot see.
- A closure stored by a type in another changed file that calls it and then clears it, or stored on an object that `self` does not keep, such as a local variable that nothing else keeps.
- Strong delegate properties. Whether they form a cycle depends on ownership in another file.
- Any `Task` body, stored or not. A task that finishes releases `self`; one that loops forever is SW-TASK-LIFETIME.
- A timer invalidated, or an observer token removed, on a real path: `viewWillDisappear`, `onDisappear`, logout, or a `stop()`, `cancel()` or `invalidate()` method that does it. When the callers of that method are not in the diff, assume they exist and do not report (the same test as SW-TASK-LIFETIME).
- A non-repeating timer.
- An object that lives as long as the app, when the code shows that it does. It is never meant to be released, so a cycle or an observer that is never removed does no harm. The code must show one of these:
  - `self` is the app delegate (a `UIApplicationDelegate` or `NSApplicationDelegate`);
  - `self` is the instance held in a `static let` or global constant, and the code shows no other instance being created;
  - `self` is a middleware or reducer of the app's single Redux-style store, for example one that provides a `Middleware<AppState>`.

  A name such as `Manager`, `Service` or `Store` is not enough, and neither is an explicit `[self]` capture. A scene delegate does not count, because scenes are disconnected while the app is running. When nothing shows the lifetime, report as usual. Even when this applies, still report a timer, observer or subscription added by code that can run more than once, such as `applicationDidBecomeActive` or a login handler, if the earlier one is not removed first. Each run adds another.
- A closure, timer or observer that captures `[weak self]` and is cleaned up in `deinit`, when its only problem is that a different capture in the same type keeps `deinit` from running. Report that capture once; do not report its consequences on other lines.

## Severity

- high: the owner is a view controller, view model, coordinator or other object created repeatedly, so the leak grows with use.
- medium: the owner is created a small, fixed number of times.

## Examples

Report: a stored sink with strong `self`.

```swift
final class ProfileViewModel {
    private var cancellables = Set<AnyCancellable>()
    var name = ""
    func bind() {
        service.userPublisher
            .sink { user in self.name = user.name }
            .store(in: &cancellables)
    }
}
```

Report: a handler stored on an owned object.

```swift
final class PlayerViewController: UIViewController {
    let player = Player()
    override func viewDidLoad() {
        super.viewDidLoad()
        player.onFinish = { self.dismiss(animated: true) }
    }
}
```

Report: `[weak self]` only on the inner closure, so the stored outer closure holds `self` strongly.

```swift
final class NetworkMonitor {
    private let monitor = NWPathMonitor()
    var isOnline = false
    func start() {
        monitor.pathUpdateHandler = { path in
            DispatchQueue.main.async { [weak self] in
                self?.isOnline = path.status == .satisfied
            }
        }
        monitor.start(queue: .global())
    }
}
```

Do not report: a non-escaping closure that looks similar.

```swift
UIView.animate(withDuration: 0.2) { self.view.alpha = 0 }
```

Do not report: a weak capture on the outer closure.

```swift
source.sink { [weak self] value in
    guard let self else { return }
    self.count = value
}
.store(in: &cancellables)
```

## Provenance

**Why it matters.** Retained objects are reachable memory, so the Leaks instrument and the memory graph do not flag them: a `self` held by a run loop, the notification center or a stored closure looks like normal use. The cost shows up instead as observers firing on screens the user has left, work running twice, and memory that grows with each visit. Clause 7, a `[weak self]` only on the inner closure, was the shape of the one true finding in this project's first real-code run.

**Sources.**

- [Apple, `addObserver(forName:object:queue:using:)`](https://developer.apple.com/documentation/foundation/notificationcenter/addobserver(forname:object:queue:using:)): "The notification center strongly holds the copied block until you remove the observer registration."
- [Apple, `Timer`](https://developer.apple.com/documentation/foundation/timer): "Run loops maintain strong references to their timers"; a repeating timer must be invalidated by the app.
- [Apple, `assign(to:on:)`](https://developer.apple.com/documentation/combine/publisher/assign(to:on:)): The subscriber "maintains a strong reference to `object`, and sets it to `nil` when the upstream publisher completes".
- [WWDC24, Analyze heap memory](https://developer.apple.com/videos/play/wwdc2024/10173/): "Be very careful when using methods as closures": a method reference captures `self`.

**Known gaps.** Changed files only: a closure handed to a type defined elsewhere is not reported unless one of the changed files shows it being stored, so a cycle that needs an unchanged file is missed. Configurations that review one file at a time (C2 and C3) miss cycles that need a second file. Strong delegate properties are left alone, even when the owner is in a changed file. A `stop()` or `invalidate()` whose callers are not in the diff is assumed to be called. An object that lives as long as the app is reported when the only sign of that is in a file outside the change.
