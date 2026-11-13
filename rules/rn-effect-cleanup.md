# RN-EFFECT-CLEANUP

A listener, subscription or repeating timer created in an effect and never removed keeps running after the screen is gone. Handlers fire on unmounted components, work is duplicated each time the screen mounts, and memory grows.

## Report when

1. A listener or subscription is created in `useEffect`, `useLayoutEffect` or `useFocusEffect` (for example `addEventListener`, `addListener`, `subscribe`, `on`, `NetInfo.addEventListener`, `Linking.addEventListener`, `Keyboard.addListener`, a socket `on`), and the effect returns no cleanup that removes it.
2. A repeating timer (`setInterval`) is created in such an effect and not cleared in its cleanup.
3. Broken fix: the effect returns a cleanup, but it does not remove every subscription the effect created.

Anchor a finding on the line that creates the listener, subscription or timer.

## Do not report

- An effect that returns the subscription's own remove function, including the implicit-return form `useEffect(() => navigation.addListener("focus", f), [navigation])`.
- A subscription owned by a library hook, such as `useAppState` or `useKeyboard`.
- A one-shot `setTimeout`. A timeout that fires late is a different, lesser problem than a leaked subscription.
- Class components (`componentDidMount`). Out of scope for this rule.
- Subscriptions created in event handlers, not in effects.
- Effects that create no subscription.

## Severity

- high: the screen or component mounts repeatedly (list items, tab screens, navigation targets).
- medium: a component mounted once for the app's lifetime.

## Examples

Report: no cleanup.

```tsx
useEffect(() => {
  AppState.addEventListener("change", (s) => setActive(s === "active"));
}, []);
```

Report: the cleanup was removed.

```tsx
useEffect(() => {
  const sub = Dimensions.addEventListener("change", onChange);
}, []);
```

Do not report: the implicit return removes it.

```tsx
useEffect(() => navigation.addListener("focus", reload), [navigation]);
```

## Provenance

TODO (owner).
