# RN-ASYNC-RACE

A request started for one value of props or state can resolve after a request for a newer value, and overwrite the newer result. The user sees results for the previous query, profile or screen.

## Report when

A request is any asynchronous call whose result can arrive late: a network call, or a local read that waits, such as `AsyncStorage`, an asynchronous database query or a file read.

1. An effect starts a request whose input comes from props or state in its dependency list, and sets state when the request resolves, with nothing that ignores or cancels a stale response.
2. A type-ahead handler, one fired on every text change, starts a request with the text and sets state when it resolves, with no such safeguard.
3. Broken fix:
   - an `AbortController` whose `signal` is never passed to the request;
   - an `AbortController` that is passed and aborted, but a later `await` that the signal does not cancel (a second request, a transform, a cache read) runs before state is set, with no other check;
   - an ignore flag that is checked but never set in the effect's cleanup;
   - a cleanup that set the flag, removed by the pull request.
4. A request inside `useFocusEffect` that sets state when it resolves, with no `isActive` flag or cancellation in its cleanup. The screen gains and loses focus repeatedly, so this applies even with an empty dependency list.

Anchor a finding on the line that starts the request. For the broken fix where an abort does not cover a later `await`, anchor on that later call.

## Do not report

- An effect with an empty dependency list, which runs once (except in `useFocusEffect`, clause 4).
- One-shot handlers such as a submit or save button.
- Working safeguards:
  - an `AbortController` with its signal passed, `abort()` in the cleanup, and no later unguarded `await` before setting state;
  - an ignore or `isActive` flag set in the cleanup;
  - a latest-request id or sequence number checked before setting state;
  - React Query or SWR.
- A request whose result sets no state.
- A local read when the code shows that its result is available immediately: every path uses only synchronous calls, such as MMKV's `getString`, an in-memory `Map` or `getFirstSync`, even if an `async` function or `Promise.resolve` wraps them. A name such as `getCachedProfile` or `loadLocal` is not enough, and neither is a read being fast. If any path can wait, such as a network fallback when nothing is saved, or the function is not shown, report as usual.
- A debounce on its own is not a safeguard, so it does not make code acceptable. A debounce combined with one of the safeguards above is fine.
- `useEffectEvent` on its own is not a safeguard either. It reads the latest values, but it does not discard a stale response.

## Severity

- high: search, filters or anything the user changes rapidly.
- medium: a value that changes rarely, such as the signed-in user, and clause 4 with an empty dependency list.

## Examples

Report: a stale search result can win.

```tsx
useEffect(() => {
  api.search(query).then(setResults);
}, [query]);
```

Report: the controller is never connected.

```tsx
useEffect(() => {
  const controller = new AbortController();
  fetch(`/orders/${id}`).then((r) => r.json()).then(setOrder);
  return () => controller.abort();
}, [id]);
```

Report: a focus effect with no flag.

```tsx
useFocusEffect(
  useCallback(() => {
    api.inbox(filter).then(setMessages);
  }, [filter]),
);
```

Do not report: the flag is set in the cleanup.

```tsx
useEffect(() => {
  let ignore = false;
  api.photos(albumId).then((p) => { if (!ignore) setPhotos(p); });
  return () => { ignore = true; };
}, [albumId]);
```

## Provenance

**Why it matters.** The bug shows only when responses arrive out of order, which happens on slow or changing networks and almost never on a developer's machine. The user sees results for the previous query or profile, with nothing in the logs.

**Sources.**

- [react.dev, You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect): The fetching example: "Imagine you type \"hello\" fast"; the fix is "a cleanup function to ignore stale responses".
- [react.dev, Synchronizing with Effects](https://react.dev/learn/synchronizing-with-effects): For fetching, "the cleanup function should either abort the fetch or ignore its result", shown with an `ignore` flag.
- [React Navigation, `useFocusEffect`](https://reactnavigation.org/docs/use-focus-effect/): "If you don't ignore the result, then you might end up with inconsistent data due to race conditions", fixed with an `isActive` flag.

**Known gaps.** A local read is reported when the only sign that its result is available immediately is in a file outside the change, such as a database's settings. Races through a global store (a Redux thunk, a context provider in another file) are not visible from one file. React Query and SWR are trusted to handle staleness. A debounce alone is treated as no safeguard, which is this rule's reading rather than react.dev's text.
