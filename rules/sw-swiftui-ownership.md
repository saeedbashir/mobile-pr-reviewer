# SW-SWIFTUI-OWNERSHIP

A SwiftUI view must declare its model with the property wrapper that matches who owns it. Get it wrong and the model is silently recreated, never updates the view, or ignores new values from the parent. The screen loses typed input, shows stale data, or does not refresh.

## Report when

The type is a SwiftUI `View`, and:

1. `@ObservedObject var model = SomeModel()` or `= SomeModel(...)`: the view creates an object it does not own. SwiftUI makes a new instance each time the parent redraws the view, and the old state is lost. It should be `@StateObject`, or `@State` with an `@Observable` class.
2. `@StateObject` or `@State` set up in the view's `init` from a parameter that changes, such as `_model = StateObject(wrappedValue: Model(id: id))` or `_text = State(initialValue: note.body)`, where the code expects the state to follow the parameter. SwiftUI creates the storage once per view identity, so later values of the parameter are ignored. Report only when the parameter clearly changes: an id, a selection, a value from the parent's state.
3. `@State` holding a class that conforms to `ObservableObject` and is not `@Observable`. `@State` does not observe `@Published` changes, so the view does not update.
4. `@StateObject` (or `@State`) set from an `init` parameter that the parent owns, and the diff shows the parent can pass a different instance later (it recreates the model, or chooses it from changing state). The child keeps the first instance and ignores the new one. The fix is to hold the parent's object without owning it: `@ObservedObject` for an `ObservableObject`; for an `@Observable` class, a plain `let` or `var`, or `@Bindable` when the child needs bindings. A parent that always passes the same instance it holds in its own `@StateObject` is harmless. When the parent is not in the diff, do not report: injecting a view model this way is a common, deliberate pattern.
5. The view creates an observable model (an `ObservableObject` or `@Observable` class) and keeps it in a plain stored property, with no property wrapper: `var model = Model()`, or `model = Model(...)` in `init`. The view does not own it, so a new instance is made whenever the parent rebuilds the view, and any state the user changed in it is lost. It should be `@State` (for `@Observable`) or `@StateObject`.

Anchor a finding on the property wrapper declaration (clauses 1, 3 and 4), or on the line that creates the model (clauses 2 and 5).

## Do not report

- `@StateObject private var model = Model()`.
- `@State private var model = Model()` where `Model` is `@Observable`.
- `@ObservedObject var model: Model` with no initial value, injected by the parent.
- `_model = StateObject(wrappedValue: model)` from an injected parameter when the parent is not in the diff.
- A plain stored property holding a model the view receives from its parent, rather than creates.
- `@EnvironmentObject` and `@Environment`.
- State seeded in `init` from a parameter named or documented as an initial value (`initialValue`, `initialQuantity`, `seed`) and not expected to stay in sync.
- `@Bindable var model: Model` for an `@Observable` model.
- UIKit code that keeps an `ObservableObject` in a plain property.

## Severity

- high: clause 1 or 3 on a screen the user types into or that shows live data.
- medium: otherwise.

## Examples

Report: an observed object created by the view.

```swift
struct SearchScreen: View {
    @ObservedObject var model = SearchModel()
    var body: some View { List(model.results) { Text($0.title) } }
}
```

Report: state that ignores a changing id.

```swift
init(orderID: Order.ID) {
    _model = StateObject(wrappedValue: OrderDetailModel(orderID: orderID))
}
```

Do not report: the view owns the object it creates.

```swift
@StateObject private var model = InboxModel()
```

## Provenance

TODO (owner): two or three sentences, in your own words, about debugging this in production. No client detail.
