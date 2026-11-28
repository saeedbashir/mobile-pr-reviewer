# RN-EFFECT-CLEANUP

A listener, subscription or repeating timer created in an effect and never removed keeps running after the screen is gone. React runs an effect again each time its dependencies change, so without a cleanup a new listener is added on every change, not only on every mount. Handlers fire on unmounted components, work is duplicated, and memory grows.

## Report when

1. A listener or subscription is created in `useEffect`, `useLayoutEffect` or `useFocusEffect` (for example `addEventListener`, `addListener`, `subscribe`, `on`, `NetInfo.addEventListener`, `Linking.addEventListener`, `Keyboard.addListener`, a socket `on`), and the effect returns no cleanup that removes it.
2. A repeating timer (`setInterval`) is created in such an effect and not cleared in its cleanup.
3. Broken fix: the effect returns a cleanup, but it does not remove every subscription the effect created.
4. Broken fix: the cleanup calls a removal API that React Native no longer has (`AppState.removeEventListener`, `Dimensions.removeEventListener`, `Linking.removeEventListener`, `Keyboard.removeListener`) instead of calling `.remove()` on the subscription that `addEventListener` or `addListener` returned, so the cleanup throws and the listener stays; or it removes a different function from the one that was subscribed.
5. `useFocusEffect` whose callback is not wrapped in `useCallback` and creates a listener, subscription or timer. React Navigation runs it again on every render while the screen is focused, so it unsubscribes and resubscribes on every render. A request in such a callback is RN-ASYNC-RACE's concern, not this rule's.
6. A `setTimeout` in an effect with a non-empty dependency list, whose callback uses those dependencies or has a side effect (navigation, a toast, analytics, a network request, storage), with no `clearTimeout` in the cleanup. An old timeout fires after the value changed. Severity low.
7. A `requestAnimationFrame` loop started in an effect with no `cancelAnimationFrame` in the cleanup.
8. Broken fix: an implicit return of a subscription object rather than a function, such as `useEffect(() => Keyboard.addListener("keyboardDidShow", f), [])`. React expects a cleanup function, so nothing is removed.

Anchor a finding on the line that creates the listener, subscription or timer, or for clause 5 on the `useFocusEffect` line.

## Do not report

- An effect that returns the subscription's own remove function, including the implicit-return form for APIs that return a function, such as `useEffect(() => navigation.addListener("focus", f), [navigation])`.
- `useSyncExternalStore(subscribe, …)` where `subscribe` returns the function that unsubscribes.
- A subscription owned by a library hook, such as `useAppState` or `useKeyboard`.
- A one-shot `setTimeout` in an effect with an empty dependency list whose callback only sets state.
- Class components (`componentDidMount`). Out of scope for this rule.
- Subscriptions created in event handlers, not in effects.
- Effects that create no subscription.

## Severity

- high: the screen or component mounts repeatedly (list items, tab screens, navigation targets).
- medium: a component mounted once for the app's lifetime.
- low: clause 6.

## Examples

Report: no cleanup.

```tsx
useEffect(() => {
  AppState.addEventListener("change", (s) => setActive(s === "active"));
}, []);
```

Report: the cleanup calls an API that no longer exists, so the subscription is never removed.

```tsx
useEffect(() => {
  AppState.addEventListener("change", onChange);
  return () => AppState.removeEventListener("change", onChange);
}, [onChange]);
```

Report: `useFocusEffect` without `useCallback`.

```tsx
useFocusEffect(() => {
  const sub = Keyboard.addListener("keyboardDidShow", onShow);
  return () => sub.remove();
});
```

Do not report: the cleanup removes the returned subscription.

```tsx
useEffect(() => {
  const sub = AppState.addEventListener("change", onChange);
  return () => sub.remove();
}, [onChange]);
```

Do not report: the implicit return removes it.

```tsx
useEffect(() => navigation.addListener("focus", reload), [navigation]);
```

## Provenance

**Why it matters.** A missing cleanup does not fail on the first render. It adds another listener, interval or subscription every time the effect's dependencies change, so handlers fire twice, then three times, on screens the user has left. No rule in the recommended React Hooks lint preset checks for a missing cleanup; `exhaustive-deps` checks dependencies only.

**Sources.**

- [react.dev, Synchronizing with Effects](https://react.dev/learn/synchronizing-with-effects): "If your Effect subscribes to something, the cleanup function should unsubscribe."
- [react.dev, `useEffect`](https://react.dev/reference/react/useEffect): "After every commit with changed dependencies, React will first run the cleanup function", and again on unmount.
- [React Native, AppState](https://reactnative.dev/docs/appstate): `addEventListener` returns an `EventSubscription`; the page's example cleans up with `subscription.remove()`.
- [React Navigation, `useFocusEffect`](https://reactnavigation.org/docs/use-focus-effect/): "If you don't wrap your effect in `React.useCallback`, the effect will run every render if the screen is focused."

**Known gaps.** Class components are out of scope, and subscriptions owned by library hooks are trusted. A `useFocusEffect` callback that is not wrapped in `useCallback` but fetches behind an `isActive` flag refetches on every render, and neither this rule nor RN-ASYNC-RACE reports it yet; it is a candidate clause.
