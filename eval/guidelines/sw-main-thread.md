# SW-MAIN-THREAD: labelling guideline

Drafted 17 November 2026 from research against Apple's documentation (URLSession, NotificationCenter, Combine `receive(on:)`, AVCaptureVideoDataOutput, Main Thread Checker) and SE-0423. Judgement calls that need the owner are marked **(draft)**.

## Provenance

TODO (owner): two or three sentences, in your own words, about a time you debugged this class of failure in production. No client, product or employer detail. Until this is written the rule has not passed the selection test.

## Anchoring convention

- Clauses 1 to 5 (UI state changed off the main thread): the first line inside the background callback that mutates UI state. One expected item per callback, not per mutated property; `line_start..line_end` spans the run of UI mutations in that callback. Two callbacks in one file (for example two delegate methods) are two expected items.
- Clause 6 (blocking work on the main thread): the blocking call itself (`Data(contentsOf:)`, `semaphore.wait()`, `DispatchQueue.main.sync`, the synchronous read or fetch).
- Broken fixes anchor on the mutation the safeguard does not cover, not on the safeguard.

## Scope

The rule applies to code that Swift 6 strict concurrency does not check: Swift 5 language mode (including callback closures inside a `@MainActor` type, which run on whatever queue calls them), or a type or function that is not `@MainActor`. In Swift 6 mode the compiler already rejects most of clause 1 inside `@MainActor` types, so a finding there would duplicate a compile error.

"UI state" means: UIKit or AppKit view and view-controller state (outlets, their properties, `reloadData()`, `endRefreshing()`, the controller's own stored properties that its views read, such as a table's data-source array); an `@Published` property of an `ObservableObject`; a property of an `@Observable` model that a SwiftUI view reads. A plain stored property on a non-UI class (a loader's `image` var) is not reported unless the diff shows it feeds a view. **(draft)**

## Report when

UI state is mutated in a callback that runs on a background thread:

1. A URLSession completion handler (`dataTask`, `downloadTask`, `uploadTask` with a closure). These run on the session's delegate queue, a background serial queue for `URLSession.shared` and for sessions created with `delegateQueue: nil`.
2. A `DispatchQueue.global()` closure or a closure on a custom `DispatchQueue(label:)` / `OperationQueue()` that is not the main queue.
3. A `NotificationCenter` block observer registered with `queue: nil`, for a notification that the diff shows (or the API documents) is posted from a background thread. With `queue: nil` the block runs synchronously on the posting thread.
4. A Combine `sink` (or `assign`) downstream of a background publisher (`URLSession.dataTaskPublisher`, `subscribe(on:)` a background scheduler, a subject sent from a background queue) with no `receive(on: DispatchQueue.main)` or `receive(on: RunLoop.main)` between the last background hop and the subscriber. A `receive(on: main)` placed upstream of a later background hop (for example before a `map` + `switchToLatest` or `flatMap` into `dataTaskPublisher`) does not count: it is a broken fix.
5. A delegate method documented to be called on a private queue: `URLSessionDelegate` and its sub-protocols on a session with `delegateQueue: nil` or a background `OperationQueue`; `AVCaptureVideoDataOutputSampleBufferDelegate` / `AVCaptureMetadataOutputObjectsDelegate` with a non-main queue; `CLLocationManagerDelegate` when the manager was created on a background thread with a run loop.

Blocking work on the main thread in UI code:

6. A synchronous call that can block for a network round-trip, disk or lock wait, in `viewDidLoad`, `viewWillAppear`, a SwiftUI `body`, an `@IBAction` or another main-thread entry point: `Data(contentsOf:)` / `String(contentsOf:)` with a remote URL or a large user file; `semaphore.wait()` or `group.wait()`; `DispatchQueue.main.sync` called from main (it traps at once); a synchronous read or JSON decode of a large file; a synchronous Core Data fetch on a background context (`performAndWait` from main) or touching a background context's objects from main.

Broken fixes, reported under the clause of the callback they sit in: `DispatchQueue.main.async` that wraps only some of the UI mutations in a background callback (the ones outside it are reported); `receive(on: main)` upstream of a later background hop (clause 4).

## Acceptable look-alikes

1. Every UI mutation in the background callback sits inside `DispatchQueue.main.async { }`.
2. The mutation sits inside `await MainActor.run { }` or `Task { @MainActor in }`.
3. A Combine pipeline with `receive(on: DispatchQueue.main)` or `receive(on: RunLoop.main)` after the last background hop and before the `sink` or `assign`.
4. A block observer registered with `queue: .main` or `queue: OperationQueue.main`, wherever the notification is posted.
5. Code running directly in a `@MainActor` function, including after an `await` such as `try await URLSession.shared.data(from:)`: the function resumes on the main actor, in Swift 5 mode too. Callback closures inside a `@MainActor` type are not covered by this look-alike in Swift 5 mode (review, 18 November 2026).
6. A background callback that touches only non-UI state: local variables, a thread-safe cache such as `NSCache`, a value handed to a completion that the caller dispatches to main.
7. SwiftUI `body`, `.task { }` and `.onAppear { }` closures, and `@State` writes after an `await` in `.task`. `@State` is documented as safe to mutate from any thread. **(draft)**
8. Small, bounded main-thread reads: `UserDefaults` reads, a small bundled resource (`Bundle.main.url(forResource:)`) read once, `FileManager.fileExists`. The reviewer cannot see file sizes; a bundled JSON file named for configuration or onboarding counts as small. **(draft)**
9. Code in Swift 6 language mode inside a `@MainActor`-isolated context: the compiler rejects the bug. Not expressible in a single-file diff without the package manifest; no case. **(draft)**
10. A delegate set up with `delegateQueue: .main` / `OperationQueue.main`, or `setSampleBufferDelegate(self, queue: .main)`. (Main-queue sample buffer delivery is a performance smell, not this rule.)

## Coverage matrix

Development rows are written (AI-assisted, as the plan allows for the development set). Test rows are the owner's, in a private repository, written after the rule file is frozen (decision 15).

| Row | Clause or look-alike | Kind | Set | Composite | Planned cases | Written |
|---|---|---|---|---|---|---|
| D1 | 1, URLSession completion handler (r1-datatask-completion) | positive | dev | no | 1 | 1 |
| D1b | 1, broken fix: main.async around only part of the UI work (r1-partial-main-async) | positive | dev | no | 1 | 1 |
| D2 | 2, DispatchQueue.global closure (r2-global-queue) | positive | dev | no | 1 | 1 |
| D3 | 3, block observer with queue: nil, posted from a private queue (r3-observer-queue-nil) | positive | dev | no | 1 | 1 |
| D4 | 4, sink on dataTaskPublisher without receive(on: main) (r4-datataskpublisher-sink) | positive | dev | no | 1 | 1 |
| D4b | 4, broken fix: receive(on: main) upstream of switchToLatest into dataTaskPublisher (r4-receive-before-switch) | positive | dev | no | 1 | 1 |
| D5 | 5, URLSessionDownloadDelegate, delegateQueue: nil (r5-urlsession-delegate) | positive | dev | no | 1 | 1 |
| D5c | 5, AVCaptureVideoDataOutput sample buffer delegate (r5-capture-delegate-composite) | positive | dev | yes, 6 files | 1 | 1 |
| D6 | 6, Data(contentsOf:) remote URL, semaphore.wait(), main.sync from main (r6-data-contents-of, r6-semaphore-wait, r6-main-sync) | positive | dev | no | 3 | 3 |
| DL1 | look-alike 1, main.async around all UI work (l1-main-async) | lookalike | dev | no | 1 | 1 |
| DL2 | look-alike 2, MainActor.run after Task.detached (l2-mainactor-run) | lookalike | dev | no | 1 | 1 |
| DL3 | look-alike 3, receive(on: main) before sink (l3-receive-on-main) | lookalike | dev | no | 1 | 1 |
| DL4 | look-alike 4, observer queue: .main, background-posted (l4-observer-queue-main) | lookalike | dev | no | 1 | 1 |
| DL5 | look-alike 5, @MainActor view model with async/await (l5-mainactor-async-await) | lookalike | dev | no | 1 | 1 |
| DL6 | look-alike 6, completion touches only NSCache (l6-completion-non-ui) | lookalike | dev | no | 1 | 1 |
| DL7 | look-alike 7, SwiftUI .task sets @State (l7-swiftui-task) | lookalike | dev | no | 1 | 1 |
| DL8 | look-alike 8, UserDefaults and bundled JSON in viewDidLoad (l8-defaults-bundled-json) | lookalike | dev | no | 1 | 1 |
| DL9 | look-alike 9, Swift 6 mode | lookalike | dev | no | 0 | 0 |
| DL10 | look-alike 10, delegate on the main queue | lookalike | dev | no | 0 | 0 |
| R1 | 1, URLSession completion | positive | test | no | 3 | 0 |
| R1b | 1, broken fix (partial main.async) | positive | test | yes | 3 | 0 |
| R2 | 2, global or custom queue | positive | test | no | 3 | 0 |
| R3 | 3, observer queue: nil | positive | test | yes | 3 | 0 |
| R4 | 4, Combine sink on background publisher | positive | test | no | 3 | 0 |
| R4b | 4, broken fix (receive(on:) misplaced) | positive | test | yes | 3 | 0 |
| R5 | 5, private-queue delegate | positive | test | yes | 3 | 0 |
| R6 | 6, blocking work on main | positive | test | no | 3 | 0 |
| L1-L10 | look-alikes 1 to 10 | lookalike | test | no | 3 each | 0 |

Development and test cases are cut from different modules of the demo app.

Cross-rule note: `eval/cases/sw-retain-cycle/dev/l2-datatask` sets a plain `image` var on a non-UI loader from a URLSession completion. Under the "UI state" definition above it is not a finding for this rule; if the owner widens the definition, that case would need a SW-MAIN-THREAD expected item or a change. **(draft)**

## Timing

TODO (owner): minutes per case for the first ten test cases.
