# RN-EFFECT-CLEANUP: labelling guideline

Drafted 13 November 2026 from plan section 3, which the owner approved. Marked **(draft)** where judgement is still needed.

## Provenance

TODO (owner): two or three sentences, in your own words, about debugging this in production. No client detail.

## Anchoring convention

The line that creates the listener, subscription or repeating timer.

## Report when

1. A listener or subscription is created in `useEffect`, `useLayoutEffect` or `useFocusEffect`, and the effect returns no cleanup that removes it.
2. A repeating timer (`setInterval`) is created in such an effect and not cleared in a cleanup.
3. Broken fix: the effect returns a cleanup, but it does not remove every subscription the effect created.

## Acceptable look-alikes

1. The effect returns the subscription's own remove function, including the implicit-return form `useEffect(() => navigation.addListener(...))`.
2. A subscription owned by a library hook (`useAppState`, `useKeyboard`).
3. A one-shot timer (`setTimeout`). **(draft: a timeout that sets state after unmount is a different, lesser problem)**
4. Class components. Out of scope.
5. Subscriptions created in event handlers, not in effects.

## Coverage matrix

| Row | Clause or look-alike | Kind | Set | Composite | Cases |
|---|---|---|---|---|---|
| R1-R3 | clauses 1 to 3, including a removed cleanup | positive | dev | 3 of 10 | 10 |
| L1-L5 | look-alikes, plus effects with no subscription | lookalike | dev | no | 10 |
| T* | every clause and look-alike, at least 3 each | both | test | a third of positives | owner |
