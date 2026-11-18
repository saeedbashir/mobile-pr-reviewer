# IAP-TXN-LIFECYCLE

A store transaction must be finished, and only after the content is delivered. Never finished, it stays open and is delivered again at the next launch, and on Android an unacknowledged purchase is refunded after three days. Finished too early, a failed delivery leaves a paying user with nothing and no retry.

Scope: Swift (StoreKit 2 and the original StoreKit), and TypeScript or JavaScript using `react-native-iap` or `expo-iap`.

## Report when

1. **StoreKit 2:** a verified `Transaction` has its content delivered (unlock, grant, entitlement update) and `finish()` is never called on that path.
2. **StoreKit 2:** `finish()` is called before the content is delivered or the server grant completes, including when the grant runs in a task that is not awaited.
3. **Original StoreKit:** a `.purchased` or `.restored` transaction has its content delivered and `finishTransaction` is never called on that path.
4. **Original StoreKit:** `finishTransaction` is called before the content is delivered.
5. **Original StoreKit:** a `.failed` transaction is handled and never finished.
6. **`react-native-iap` / `expo-iap`:** content is delivered and `finishTransaction` is never called on that path.
7. **`react-native-iap` / `expo-iap`:** `finishTransaction` is called before the server grant completes.
8. **Original StoreKit:** `finishTransaction` is reachable for a `.purchasing` transaction, including through a `default:` branch. StoreKit raises an exception.
9. **`react-native-iap` / `expo-iap`:** a product the code treats as consumable (coins, credits, gems, tokens, lives, or a grant that adds to a balance) is finished with `isConsumable` left out or `false`. The default is `false`, so on Android it is acknowledged but not consumed, and the user cannot buy it again.

Anchor a finding on the line that delivers the content, or, for clauses 2, 4, 7, 8 and 9, on the line that finishes.

## Do not report

- `.purchasing` and `.deferred` transactions left open, which is correct.
- A transaction deliberately left unfinished because verification or the server grant failed, when it will come back: the code retries from `Transaction.unfinished`, relies on the replay of unfinished transactions at the next launch (`Transaction.updates`, or the original StoreKit queue), or, with `react-native-iap` or `expo-iap`, re-reads open purchases with `getAvailablePurchases` on launch or resume. On Android a purchase listener alone is not enough: Google Play does not deliver an unacknowledged purchase again, and refunds it after three days. `Transaction.updates` does not deliver it again while the app keeps running.
- An unverified StoreKit 2 transaction that is finished without granting anything.
- An Android purchase in the pending state that is correctly neither granted nor finished.
- Code using RevenueCat (`Purchases`), Adapty, Qonversion or a similar SDK with its default completion, where the SDK finishes transactions itself. With RevenueCat's `purchasesAreCompletedBy: .myApp` (formerly observer mode), the app must finish them, so its purchase code is in scope.
- A library-managed purchase flow that finishes purchases itself.
- A file that only starts a purchase and hands the result to code not shown.
- Code that reads purchases the user already owns, such as a restore button or a refresh on launch (`getAvailablePurchases`, `Transaction.currentEntitlements`, `AppStore.sync`), to apply an entitlement, when new purchases are finished elsewhere, for example in the purchase listener. Reading an owned purchase is not delivering a new transaction. Report it only if the code shows it is handling purchases that were never finished or acknowledged.
- A subscription or other non-consumable finished with `isConsumable: false`.
- Use of the deprecated `finishTransaction(_:)` by itself. Deprecation is not this rule's concern.
- Correct order: verify, deliver, then finish.
- Whether an app listens to `Transaction.updates` at all, and whether content is granted from an unverified payload. Those are other questions.

## Severity

- high: the affected path is a successful purchase, so a paying user is affected, or StoreKit raises an exception (clause 8).
- medium: the affected path is a failure, restore or retry.

## Examples

Report: a failure never finished.

```swift
case .failed:
    showError(transaction.error)
```

Report: finished before the server grant.

```ts
await finishTransaction({ purchase, isConsumable: true });
const ok = await api.grantCoins(purchase.productId, purchase.transactionReceipt);
```

Report: a consumable finished as if it were not.

```ts
await api.grantCoins(purchase.productId, purchase.purchaseToken);
await finishTransaction({ purchase });
```

Do not report: deliberately open after a failed grant, retried from `Transaction.unfinished`.

```swift
guard await api.grant(transaction.productID) else { return }
await transaction.finish()
```

Do not report: states that must stay open.

```swift
case .purchasing, .deferred:
    break
```

## Provenance

TODO (owner): two or three sentences, in your own words, about debugging this in production. No client detail.
