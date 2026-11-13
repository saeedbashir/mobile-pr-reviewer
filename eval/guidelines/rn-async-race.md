# RN-ASYNC-RACE: labelling guideline

Drafted 13 November 2026 from plan section 3, which the owner approved. Marked **(draft)** where judgement is still needed.

## Provenance

TODO (owner): two or three sentences, in your own words, about debugging this in production. No client detail.

## Anchoring convention

The line that starts the request (the call whose result is later set into state).

## Report when

1. An effect starts a request keyed on props or state (they are in its dependency list) and sets state when it resolves, with nothing to ignore or cancel a stale response.
2. A type-ahead handler (fired on every text change) does the same.
3. Broken fix: an `AbortController` whose signal is never passed to the request; an ignore flag that is never set in the cleanup; a cleanup that was removed.

## Acceptable look-alikes

1. An effect with an empty dependency list, which runs once.
2. One-shot handlers such as a submit button.
3. Correct safeguards: `AbortController` with the signal passed and `abort()` in the cleanup; an ignore flag set in the cleanup; a latest-request id or sequence guard; React Query; SWR.
4. A resolved promise that sets no state.
5. A debounce alone is not a safeguard, because the request it starts can still return late. **(draft)**

## Coverage matrix

| Row | Clause or look-alike | Kind | Set | Composite | Cases |
|---|---|---|---|---|---|
| R1-R3 | clauses 1 to 3, including a removed cleanup | positive | dev | 3 of 10 | 10 |
| L1-L4 | look-alikes 1 to 4 | lookalike | dev | no | 10 |
| T* | every clause and look-alike, at least 3 each | both | test | a third of positives | owner |
