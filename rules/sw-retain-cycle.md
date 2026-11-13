# SW-RETAIN-CYCLE

An object keeps something that strongly captures the object itself, so neither is ever released. Memory grows, observers fire on screens the user has left, and work runs twice.

## Report when

`self` is a class instance, and something that outlives the current call, and that `self` keeps (directly or through objects it owns), captures `self` strongly:

1. A closure stored in a property of `self`, or of an object `self` owns, that uses `self` (explicitly or implicitly) with no `[weak self]` or `[unowned self]` capture.
2. A Combine `sink` whose subscription `self` keeps (in its cancellables or a property) and whose closure uses `self` strongly.
3. A method reference passed where a stored closure is expected, such as `.sink(receiveValue: self.handle)`. It captures `self` strongly with no closure in sight.
4. A block-based `NotificationCenter` observer whose closure uses `self` strongly. It leaks whether or not the token is kept.
5. A repeating block `Timer`, a target/selector `Timer`, or a `CADisplayLink` with `self` as target, with no invalidation path except `deinit`. `deinit` never runs while the timer holds `self`.
6. `assign(to:on: self)` whose subscription `self` keeps.

## Do not report

- Non-escaping closures: `map`, `filter`, `forEach`, `sorted`, `UIView.animate`, `withAnimation`.
- One-shot closures that are released after they run: a single `DispatchQueue.main.async`, a `URLSession` data-task completion.
- `self` that is a struct or enum, including every SwiftUI `View`.
- Closures that capture `[weak self]` or `[unowned self]`, including ones that rebind with `guard let self`.
- `assign(to: &$published)`, which does not retain `self`.
- A closure passed to a type defined in another file when nothing in this file shows that type storing it. Do not assume storage you cannot see.
- Strong delegate properties. Whether they form a cycle depends on ownership in another file.
- A stored `Task` whose body loops (`for await`, `while true`). That is a different rule. Do not report it here.
- A timer invalidated on a real path, such as `viewWillDisappear` or a `stop()` method that is called.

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

Do not report: a non-escaping closure that looks similar.

```swift
UIView.animate(withDuration: 0.2) { self.view.alpha = 0 }
```

Do not report: a weak capture.

```swift
source.sink { [weak self] value in
    guard let self else { return }
    self.count = value
}
.store(in: &cancellables)
```

## Provenance

TODO (owner): two or three sentences, in your own words, about debugging this in production. No client detail.
