# SW-MAIN-THREAD

UIKit and SwiftUI state must change on the main thread, and the main thread must not block. A UI change from a background callback produces crashes, corrupted layout and lost updates, usually rarely and hard to reproduce. Blocking work on the main thread freezes the screen and gets the app killed by the watchdog.

Scope: code that Swift 6 strict concurrency does not check. In Swift 5 language mode that includes callback closures inside a `@MainActor` type: a completion handler, a GCD closure or a Combine `sink` still runs on whatever queue calls it. In Swift 6 mode the compiler rejects most of these inside `@MainActor` types.

"UI state" means view and view-controller state (outlets and their properties, `reloadData()`, `endRefreshing()`, a controller's stored properties that its views read, such as a table's data-source array), an `@Published` property of an `ObservableObject`, or a property of an `@Observable` model that a view reads. A plain property of a non-UI class is not UI state unless the code shows a view reads it.

## Report when

UI state is changed in a callback that runs on a background thread:

1. A URLSession completion handler (`dataTask`, `downloadTask`, `uploadTask` with a closure). It runs on the session's delegate queue, which is a background queue for `URLSession.shared` and for sessions created with `delegateQueue: nil`.
2. A closure on `DispatchQueue.global()`, on a custom `DispatchQueue(label:)`, or on an `OperationQueue()` that is not the main queue.
3. A `NotificationCenter` block observer registered with `queue: nil`, for a notification the code shows (or the API documents) is posted from a background thread. With `queue: nil` the block runs on the posting thread.
4. A Combine `sink` or `assign` downstream of a background publisher (`dataTaskPublisher`, `subscribe(on:)` a background scheduler, a subject sent from a background queue), with no `receive(on: DispatchQueue.main)` or `receive(on: RunLoop.main)` after the last background step.
5. A delegate method called on a private queue: a `URLSessionDelegate` method on a session with `delegateQueue: nil` or a background queue; an `AVCaptureVideoDataOutputSampleBufferDelegate` or `AVCaptureMetadataOutputObjectsDelegate` set with a background queue.

Blocking work on the main thread:

6. In `viewDidLoad`, `viewWillAppear`, a SwiftUI `body`, an `@IBAction` or another main-thread entry point: `Data(contentsOf:)` or `String(contentsOf:)` with a remote URL or a large user file; `semaphore.wait()` or `group.wait()`; `DispatchQueue.main.sync` called from the main thread (it traps at once); a synchronous read or decode of a large file; a synchronous Core Data fetch through a background context (`performAndWait` from main).

Broken fixes count under the clause of the callback they sit in:

- `DispatchQueue.main.async` that wraps only some of the UI changes in a background callback. Report the changes left outside it.
- `receive(on: main)` placed before a later background step, such as a `map` and `switchToLatest` or a `flatMap` into `dataTaskPublisher`. It does not apply to what comes after.

Anchor a finding on the first line in the background callback that changes UI state, once per callback. For clause 6, anchor on the blocking call. For a broken fix, anchor on the change the safeguard does not cover.

## Do not report

- Every UI change in the callback is inside `DispatchQueue.main.async { }`, `await MainActor.run { }` or `Task { @MainActor in }`.
- A Combine pipeline with `receive(on: DispatchQueue.main)` or `receive(on: RunLoop.main)` after the last background step.
- A block observer registered with `queue: .main` or `queue: OperationQueue.main`.
- Code running directly in a `@MainActor` function, including after an `await` such as `try await URLSession.shared.data(from:)`: it resumes on the main actor. This does not cover callback closures inside a `@MainActor` type in Swift 5 mode (see Scope).
- A delegate set up with `delegateQueue: .main` or a main-queue sample buffer queue.
- A background callback that changes only non-UI state: local variables, a thread-safe cache such as `NSCache`, or a value handed to a completion that the caller moves to the main thread.
- SwiftUI `body`, `.task { }` and `.onAppear { }` closures, and `@State` writes after an `await` in `.task`.
- Small, bounded reads on the main thread: `UserDefaults`, a small bundled configuration or onboarding file read once, `FileManager.fileExists`.

## Severity

- high: a UI change from a background thread on a path that runs often (every network response, every frame, every notification).
- medium: blocking work on the main thread, or a background UI change on a rare path.

## Examples

Report: a table reloaded from a data-task completion.

```swift
URLSession.shared.dataTask(with: url) { data, _, _ in
    self.orders = decode(data)
    self.tableView.reloadData()
}.resume()
```

Report: only part of the update moved to the main queue.

```swift
api.fetch { result in
    DispatchQueue.main.async { self.items = result }
    self.refreshControl.endRefreshing()
}
```

Do not report: the pipeline returns to the main queue first.

```swift
URLSession.shared.dataTaskPublisher(for: url)
    .map(\.data)
    .decode(type: [Headline].self, decoder: JSONDecoder())
    .replaceError(with: [])
    .receive(on: DispatchQueue.main)
    .assign(to: &$headlines)
```

## Provenance

**Why it matters.** A UI change from a background thread fails rarely and hard to reproduce: a crash, a corrupted layout, a lost update. Blocking work on the main thread freezes the app. In Swift 5 mode the compiler does not catch either, and the Main Thread Checker only finds them at run time, on a path someone exercised.

**Sources.**

- [Afjehei, Chen and Tsantalis, iPerfDetector: Characterizing and detecting performance anti-patterns in iOS applications (Empirical Software Engineering, 2019)](https://doi.org/10.1007/s10664-019-09703-y): An empirical study of performance anti-patterns in iOS apps, for background reading.
- [Apple, `addObserver(forName:object:queue:using:)`](https://developer.apple.com/documentation/foundation/notificationcenter/addobserver(forname:object:queue:using:)): With a `nil` queue, "the block runs synchronously on the posting thread".
- [Apple, Diagnosing memory, thread, and crash issues early](https://developer.apple.com/documentation/xcode/diagnosing-memory-thread-and-crash-issues-early): The Main Thread Checker "verifies that system APIs that must run on the main thread actually do run on that thread", at run time.
- [SE-0423, Dynamic actor isolation enforcement](https://github.com/swiftlang/swift-evolution/blob/main/proposals/0423-dynamic-actor-isolation.md): Swift 6 adds runtime checks for some cases the compiler cannot verify statically.

**Known gaps.** Code in Swift 6 language mode gets most of this from the compiler, so findings there are lower severity. The queue a delegate or callback runs on is often set in another file; when it is not visible, the rule does not guess.
