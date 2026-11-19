# SW-SWIFTUI-OWNERSHIP: labelling guideline

Drafted 17 November 2026 from Apple's documentation for `StateObject`, `ObservedObject`, `State` and `Bindable`. Judgement calls the documentation does not settle are marked **(draft)** for the owner to confirm.

## Provenance

TODO (owner): two or three sentences, in your own words, about a time you debugged this class of failure in production. No client, product or employer detail. Until this is written the rule has not passed the selection test.

## Anchoring convention

- Clauses 1, 3 and 4: the line with the property wrapper declaration (`@ObservedObject var model = ...`, `@State private var store = ...`, `@StateObject var player: ...`).
- Clause 2: the line in `init` that creates the state (`_model = StateObject(wrappedValue: ...)`, `_text = State(initialValue: ...)`), not the declaration.

## Report when

The view is a SwiftUI `View`, and the way it declares or creates its model does not match who owns the model:

1. `@ObservedObject var model = SomeModel()` or `= SomeModel(...)`: an observed object created inline by the view. SwiftUI does not own it, so a new instance is made each time the parent re-renders the view and its state is lost. It should be `@StateObject` (or `@State` with an `@Observable` class).
2. `@StateObject` or `@State` initialised in the view's `init` from a parameter that changes (`_model = StateObject(wrappedValue: Model(id: id))`, `_text = State(initialValue: note.body)`), where the code expects the state to follow the parameter. SwiftUI creates the storage once for the view's identity, so later values of the parameter are ignored. Report only when the parameter clearly changes: an id, a selection, a value from the parent's state. Not a constant configuration. **(draft: how much evidence of change is needed when the parent is not in the diff)**
3. `@State var model: SomeClass` (or `@State private var model = SomeClass()`) where the class conforms to `ObservableObject` and is not `@Observable`. `@State` does not subscribe to `objectWillChange`, so the view does not update on `@Published` changes.
4. `@StateObject var model: Model` (or `@State`) set from an init parameter that the parent owns, such as `_model = StateObject(wrappedValue: model)`, when the diff shows the parent can pass a different instance later. The child keeps the first one. The child should use `@ObservedObject` for an `ObservableObject`, or a plain property (or `@Bindable`) for an `@Observable` class. **(draft)**

5. The view creates an observable model (`ObservableObject` or `@Observable`) and keeps it in a plain stored property with no property wrapper, inline or in `init`. A new instance is made whenever the parent rebuilds the view. Added 18 November 2026 after this shape appeared twice in public tuning-window code. Anchor: the line that creates the model.

Clause 4 is narrowed: report it only when the diff shows the parent can pass a different instance later. A tuning-window false positive was an injected `@StateObject` with the parent out of view, and a review pointed out that a parent always passing the same instance is harmless.

## Acceptable look-alikes

1. `@StateObject private var model = Model()`: the view owns and creates it.
2. `@State private var model = Model()` where `Model` is `@Observable`.
3. `@ObservedObject var model: Model` with no initializer: injected by the parent.
4. `@EnvironmentObject var session: Session`.
5. State seeded in `init` from a parameter documented or named as initial (`initialValue`, `initialQuantity`, `seed`) and never expected to stay in sync.
6. `@Bindable var model: Model` for an `@Observable` model.
7. UIKit code: a view controller that creates or holds an `ObservableObject` in a plain property.
8. `_model = StateObject(wrappedValue: model)` from an injected parameter, with the parent not in the diff.

## Coverage matrix

Development rows are written (AI-assisted, as the plan allows for the development set). Test rows are the owner's, in a private repository, written after the rule file is frozen (decision 15).

| Row | Clause or look-alike | Kind | Set | Composite | Planned cases | Written |
|---|---|---|---|---|---|---|
| D1 | 1, `@ObservedObject` created inline | positive | dev | 1 of 2 | 2 | 2 |
| D2 | 2, `@StateObject` / `@State` created in `init` from a changing parameter | positive | dev | no | 2 | 2 |
| D3 | 3, `@State` holding an `ObservableObject` class | positive | dev | no | 1 | 1 |
| D4 | 4, `@StateObject` for a model the parent owns | positive | dev | no | 1 | 1 |
| D5 | 5, observable model created by the view in a plain property | positive | dev | no | 1 | 1 |
| DL8 | look-alike 8, `@StateObject` from an injected model, parent not in the diff | lookalike | dev | no | 1 | 1 |
| DL1-DL7 | look-alikes 1 to 7 | lookalike | dev | no | 7 | 7 |
| R1 | 1, inline `@ObservedObject` | positive | test | no | 3 | 0 |
| R2 | 1, inline `@ObservedObject` with arguments | positive | test | yes | 3 | 0 |
| R3 | 2, state from a changing id or selection | positive | test | 1 of 3 | 3 | 0 |
| R4 | 2, broken fix: `.id(...)` missing or `onChange` updating the wrong property | positive | test | no | 3 | 0 |
| R5 | 3, `@State` with an `ObservableObject` | positive | test | 1 of 3 | 3 | 0 |
| R6 | 4, `@StateObject` for an injected model | positive | test | 1 of 3 | 3 | 0 |
| L1-L7 | look-alikes 1 to 7 | lookalike | test | no | 3 each | 0 |

Development and test cases are cut from different modules of the demo app.

## Timing

TODO (owner): minutes per case for the first ten test cases.
