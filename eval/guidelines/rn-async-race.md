# RN-ASYNC-RACE: labelling guideline

Drafted 13 November 2026 from plan section 3, which the owner approved. Marked **(draft)** where judgement is still needed.

## Provenance

TODO (owner): two or three sentences, in your own words, about debugging this in production. No client detail.

## Anchoring convention

The line that starts the request (the call whose result is later set into state). When an aborted request is followed by an unguarded `await` whose result is set into state (clause 3), that later call is the anchor.

## Report when

1. An effect starts a request keyed on props or state (they are in its dependency list) and sets state when it resolves, with nothing to ignore or cancel a stale response.
2. A type-ahead handler (fired on every text change) does the same.
3. Broken fix: an `AbortController` whose signal is never passed to the request; an `AbortController` whose signal is passed and aborted, but a later unguarded `await` (one the signal does not cancel) still sets state; an ignore flag that is never set in the cleanup; a cleanup that was removed.
4. A `useFocusEffect` callback starts an async call that sets state, with no `isActive` flag or cancellation. Focus and blur repeat, so the empty-dependency exclusion (look-alike 1) does not apply here.

`useEffectEvent` (React 19.2) is not a safeguard. It reads the latest values but does not discard a stale response, so an effect that sets state through one is judged as if it set state directly.

## Acceptable look-alikes

1. An effect with an empty dependency list, which runs once. Not a `useFocusEffect` callback, which reruns on every focus.
2. One-shot handlers such as a submit button.
3. Correct safeguards (in an effect or a `useFocusEffect` callback): `AbortController` with the signal passed, `abort()` in the cleanup, and no further unguarded `await` before state is set; an ignore flag (`isActive` in `useFocusEffect`) set in the cleanup; a latest-request id or sequence guard; React Query; SWR.
4. A resolved promise that sets no state.
5. A debounce alone is not a safeguard, because the request it starts can still return late. **(draft)**
6. A local read that the code shows is available immediately: every path is synchronous, even inside an `async` function. A read that waits (`AsyncStorage`, asynchronous SQLite, a file), a name such as `getCachedProfile`, or a path that can reach the network does not count. **(draft, version 2, prompted by the held-out finding on Rocket.Chat, 30 November 2026, which it may not fix; the cases are new code)**

## Coverage matrix

| Row | Clause or look-alike | Kind | Set | Composite | Cases |
|---|---|---|---|---|---|
| R1-R3 | clauses 1 to 3, including a removed cleanup | positive | dev | 3 of 10 | 10 |
| L1-L4 | look-alikes 1 to 4 | lookalike | dev | no | 10 |
| R4 | clause 4, `useFocusEffect` with no `isActive` flag (r11) | positive | dev | no | 1 |
| R3b | clause 3, signal passed and aborted, then an unguarded `await` sets state (r12) | positive | dev | no | 1 |
| R-EE | `useEffectEvent` is not a safeguard (r13) | positive | dev | no | 1 |
| L3b | look-alike 3, `useFocusEffect` with `isActive` flag (l11) | lookalike | dev | no | 1 |
| L6 | look-alike 6, immediate local read (l12) | lookalike | dev | no | 1 |
| R6 | limits of look-alike 6: AsyncStorage, asynchronous SQLite, named as cached, network fallback (r14 to r17) | positive | dev | no | 4 |
| L6b | look-alike 6, immediate local read after a request-id check (l13) | lookalike | dev | no | 1 |
| R6b | a request-id check, then an unguarded second request or AsyncStorage read (r18, r19) | positive | dev | no | 2 |
| T* | every clause and look-alike, at least 3 each | both | test | a third of positives | owner |
