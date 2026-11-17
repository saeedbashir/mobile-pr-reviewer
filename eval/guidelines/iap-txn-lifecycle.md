# IAP-TXN-LIFECYCLE: labelling guideline

Drafted 13 November 2026 from plan section 3, which the owner approved. The plan says the owner writes this rule; the draft only makes the plan's table usable for the development set. Marked **(draft)** where judgement is still needed.

## Provenance

TODO (owner): two or three sentences, in your own words, about a time you debugged a purchase that was never finished, or finished too early, in production. No client detail.

## Anchoring convention

The line that delivers the content: the unlock, grant or entitlement update. Where finishing is itself the mistake (finishing too early, finishing a `.purchasing` transaction, finishing a consumable without the flag: clauses 2, 4, 7, 8 and 9), the line that finishes. **(draft)**

## Scope

- Swift (StoreKit 2 and the original StoreKit), and TypeScript with `react-native-iap` 12 to 14 or `expo-iap` 2. **(draft: confirm the versions)** The current API, in `react-native-iap` 17.x and `expo-iap` 6.x, is `finishTransaction({ purchase, isConsumable })`, where `isConsumable` defaults to false.
- Kotlin and Java are out of scope. Native Google Play Billing (`BillingClient` acknowledge and consume calls in Kotlin or Java) stays out of scope until Kotlin files are supported.

## Report when

1. StoreKit 2: a verified transaction is delivered and `finish()` is never called on that path.
2. StoreKit 2: `finish()` is called before delivery.
3. Original StoreKit: `.purchased` or `.restored` is delivered and `finishTransaction` is never called.
4. Original StoreKit: `finishTransaction` is called before delivery.
5. Original StoreKit: `.failed` is handled and never finished.
6. `react-native-iap` or `expo-iap`: content is delivered and `finishTransaction` is never called.
7. `react-native-iap` or `expo-iap`: `finishTransaction` is called before the server grant.
8. Original StoreKit: a `.purchasing` transaction reaches `finishTransaction`, for example through a `default:` branch that finishes every state it does not name. Finishing a `.purchasing` transaction raises an exception. Added 17 November 2026.
9. `react-native-iap` or `expo-iap`: a consumable (coins, credits, any product meant to be bought again) is finished without `isConsumable: true`. The flag defaults to false; on Android the purchase is then acknowledged but not consumed, so it cannot be bought again. Added 17 November 2026.

Not this rule: finishing before verification, or granting from an unverified payload. Granting from unverified data belongs to IAP-UNVERIFIED-UNLOCK; finishing an unverified transaction without granting anything is look-alike 11. Removed as a clause 17 November 2026.

## Acceptable look-alikes

1. `.purchasing` and `.deferred`, which must not be finished.
2. A StoreKit 2 transaction left unfinished because the server grant failed. `Transaction.updates` replays unfinished transactions only once, at app launch; a transaction left open is retried from `Transaction.unfinished` or at the next launch.
3. RevenueCat, Adapty or another SDK left on its default completion, where the SDK finishes transactions itself. Not when RevenueCat is configured with `purchasesAreCompletedBy: .myApp(storeKitVersion:)` (observer mode): the app must then finish transactions, and clause 1, 3 or 6 applies. Narrowed 17 November 2026.
4. Correct order in StoreKit 2: verify, deliver, then finish.
5. Correct order in the original StoreKit, with every state handled.
6. React Native, correct order: grant on the server, then finish.
7. React Native: left open after a failed grant, since the listener fires again.
8. An Android purchase in the pending state, neither granted nor finished.
9. A file that only starts a purchase and hands the transaction to code not shown.
10. A restore or launch refresh that reads already-owned purchases to apply an entitlement, with new purchases finished in the listener. Added 13 November 2026 from the first real-code run, where it was the only finding and was judged arguable.
11. StoreKit 2: an unverified transaction finished without granting anything (logged at most). Apple's sample ignores unverified transactions; finishing one only clears it from the queue. Added 17 November 2026.
12. A library-managed purchase flow: a `useIAP` hook from `react-native-iap` or `expo-iap`, where the purchase callback grants and then finishes, or a library flow that finishes purchases itself. Added 17 November 2026.
13. A subscription or non-consumable finished with `isConsumable: false` or with the flag left out, which is correct: it is acknowledged, not consumed. Added 17 November 2026.
14. An Android subscription renewal that the app neither acknowledges nor finishes. Only the first purchase needs acknowledging; renewals need nothing. Added 17 November 2026.
15. A deprecated form of `finishTransaction` (for example the older positional arguments) used by itself, when the order and the consumable flag are right. A deprecation is not a lifecycle bug. Added 17 November 2026.

## Coverage matrix

| Row | Clause or look-alike | Kind | Set | Composite | Cases |
|---|---|---|---|---|---|
| R1-R7 | clauses 1 to 7 | positive | dev | 2 of 10 | 10 |
| R6b | 6 (and 1), RevenueCat with `purchasesAreCompletedBy: .myApp`, app never finishes | positive | dev | yes | 1 |
| R8 | 8, original StoreKit, `default:` branch finishes `.purchasing` | positive | dev | no | 1 |
| R9 | 9, `react-native-iap`, coins finished without `isConsumable` | positive | dev | no | 1 |
| L1-L9 | look-alikes 1 to 9 | lookalike | dev | no | 10 |
| L10 | look-alike 10, restore or launch refresh | lookalike | dev | no | 0 |
| L11 | look-alike 11, unverified transaction finished without granting | lookalike | dev | no | 1 |
| L12 | look-alike 12, library-managed purchase flow (`useIAP`) | lookalike | dev | no | 1 |
| L13 | look-alike 13, subscription finished with `isConsumable: false` | lookalike | dev | no | 1 |
| L14 | look-alike 14, Android subscription renewal not acknowledged | lookalike | dev | no | 0 |
| L15 | look-alike 15, deprecated `finishTransaction` by itself | lookalike | dev | no | 0 |
| T* | every clause and look-alike, at least 3 each | both | test | a third of positives | owner |

## Timing

TODO (owner).
