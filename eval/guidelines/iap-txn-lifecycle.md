# IAP-TXN-LIFECYCLE: labelling guideline

Drafted 13 November 2026 from plan section 3, which the owner approved. The plan says the owner writes this rule; the draft only makes the plan's table usable for the development set. Marked **(draft)** where judgement is still needed.

## Provenance

TODO (owner): two or three sentences, in your own words, about a time you debugged a purchase that was never finished, or finished too early, in production. No client detail.

## Anchoring convention

The line that delivers the content: the unlock, grant or entitlement update. Where finishing happens before delivery, the line that finishes. **(draft)**

## Scope

- Swift (StoreKit 2 and the original StoreKit), and TypeScript with `react-native-iap` 12 to 14 or `expo-iap` 2. **(draft: confirm the versions)**
- Kotlin and Java are out of scope.

## Report when

1. StoreKit 2: a verified transaction is delivered and `finish()` is never called on that path.
2. StoreKit 2: `finish()` is called before delivery, or before verification completes.
3. Original StoreKit: `.purchased` or `.restored` is delivered and `finishTransaction` is never called.
4. Original StoreKit: `finishTransaction` is called before delivery.
5. Original StoreKit: `.failed` is handled and never finished.
6. `react-native-iap` or `expo-iap`: content is delivered and `finishTransaction` is never called.
7. `react-native-iap` or `expo-iap`: `finishTransaction` is called before the server grant.

## Acceptable look-alikes

1. `.purchasing` and `.deferred`, which must not be finished.
2. A StoreKit 2 transaction left unfinished because the server grant failed, and retried from `Transaction.unfinished` or `Transaction.updates`.
3. RevenueCat, Adapty or another SDK that finishes transactions itself.
4. Correct order in StoreKit 2: verify, deliver, then finish.
5. Correct order in the original StoreKit, with every state handled.
6. React Native, correct order: grant on the server, then finish.
7. React Native: left open after a failed grant, since the listener fires again.
8. An Android purchase in the pending state, neither granted nor finished.
9. A file that only starts a purchase and hands the transaction to code not shown.
10. A restore or launch refresh that reads already-owned purchases to apply an entitlement, with new purchases finished in the listener. Added 13 November 2026 from the first real-code run, where it was the only finding and was judged arguable.

## Coverage matrix

| Row | Clause or look-alike | Kind | Set | Composite | Cases |
|---|---|---|---|---|---|
| R1-R7 | clauses 1 to 7 | positive | dev | 3 of 10 | 10 |
| L1-L9 | look-alikes 1 to 9 | lookalike | dev | no | 10 |
| T* | every clause and look-alike, at least 3 each | both | test | a third of positives | owner |

## Timing

TODO (owner).
