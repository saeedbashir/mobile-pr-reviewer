# RN-EFFECT-CLEANUP: labelling guideline

Drafted 13 November 2026 from plan section 3, which the owner approved. Marked **(draft)** where judgement is still needed.

## Provenance

TODO (owner): two or three sentences, in your own words, about debugging this in production. No client detail.

## Anchoring convention

The line that creates the listener, subscription or repeating timer. For clause 5, the `useFocusEffect` line; for clause 6, the `setTimeout` line; for clause 7, the first `requestAnimationFrame` call that starts the loop.

## Report when

1. A listener or subscription is created in `useEffect`, `useLayoutEffect` or `useFocusEffect`, and the effect returns no cleanup that removes it.
2. A repeating timer (`setInterval`) is created in such an effect and not cleared in a cleanup.
3. Broken fix: the effect returns a cleanup, but it does not remove every subscription the effect created.
4. Broken fix: the cleanup calls an API that no longer exists, or removes a different function than the one subscribed. Current React Native core APIs (`AppState.addEventListener`, `Dimensions.addEventListener`, `Keyboard.addListener`, `Linking.addEventListener`) return a subscription removed with `.remove()`; `AppState.removeEventListener`, `Keyboard.removeListener` and the like are gone, so the returned subscription is never removed.
5. `useFocusEffect` is given an inline callback not wrapped in `useCallback`. It re-runs on every render while the screen is focused, re-subscribing each time, even when the callback returns a cleanup.
6. A `setTimeout` in an effect with non-empty dependencies, not cleared in a cleanup, whose callback uses those dependencies or performs a side effect (navigation, toast, analytics, network, storage). A dependency change leaves the stale timer to fire. Severity low.
7. A `requestAnimationFrame` loop started in an effect with no `cancelAnimationFrame` in a cleanup.

A missing cleanup re-subscribes on every dependency change, not only on remount: each run of the effect adds another listener while the earlier ones stay attached.

## Acceptable look-alikes

1. The effect returns the subscription's own remove function, including the implicit-return form `useEffect(() => navigation.addListener(...))`.
2. A subscription owned by a library hook (`useAppState`, `useKeyboard`).
3. A one-shot timer (`setTimeout`) in an effect with empty dependencies whose callback only sets state. **(draft: a timeout that sets state after unmount is a different, lesser problem)** A timeout keyed on changing dependencies, or one with a side effect, is clause 6.
4. Class components. Out of scope.
5. Subscriptions created in event handlers, not in effects.
6. `useSyncExternalStore` with a `subscribe` function that returns its own unsubscribe. React owns the subscription and calls the unsubscribe.

## Coverage matrix

| Row | Clause or look-alike | Kind | Set | Composite | Cases |
|---|---|---|---|---|---|
| R1-R3 | clauses 1 to 3, including a removed cleanup | positive | dev | 3 of 10 | 10 |
| L1-L5 | look-alikes, plus effects with no subscription | lookalike | dev | no | 10 |
| R11 | clause 4, cleanup calls a removed API | positive | dev | no | 1 |
| R12 | clause 5, `useFocusEffect` without `useCallback` | positive | dev | no | 1 |
| R13 | clause 6, timeout keyed on a changing dependency with a side effect | positive | dev | no | 1 |
| R14 | clause 7, `requestAnimationFrame` loop with no cancel | positive | dev | no | 1 |
| L11 | look-alike 6, `useSyncExternalStore` subscribe returns its unsubscribe | lookalike | dev | no | 1 |
| T* | every clause and look-alike, at least 3 each | both | test | a third of positives | owner |
