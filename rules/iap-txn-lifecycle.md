# IAP-TXN-LIFECYCLE

A store transaction must be finished, and only after the content is delivered. Never finished, the store redelivers it on every launch, and on Android an unacknowledged purchase is refunded after three days. Finished too early, a failed delivery leaves a paying user with nothing and no retry.

Scope: Swift (StoreKit 2 and the original StoreKit), and TypeScript or JavaScript using `react-native-iap` or `expo-iap`.

## Report when

1. **StoreKit 2:** a verified `Transaction` has its content delivered (unlock, grant, entitlement update) and `finish()` is never called on that path.
2. **StoreKit 2:** `finish()` is called before the content is delivered or the server grant completes, or before verification has succeeded (for example on `unsafePayloadValue`).
3. **Original StoreKit:** a `.purchased` or `.restored` transaction has its content delivered and `finishTransaction` is never called on that path.
4. **Original StoreKit:** `finishTransaction` is called before the content is delivered.
5. **Original StoreKit:** a `.failed` transaction is handled and never finished.
6. **`react-native-iap` / `expo-iap`:** content is delivered and `finishTransaction` is never called on that path.
7. **`react-native-iap` / `expo-iap`:** `finishTransaction` is called before the server grant completes.

Anchor a finding on the line that delivers the content, or, for clauses 2, 4 and 7, on the line that finishes too early.

## Do not report

- `.purchasing` and `.deferred` transactions, which must not be finished.
- A transaction deliberately left unfinished because verification or the server grant failed, when it will be delivered again: the code reads `Transaction.unfinished` or `Transaction.updates`, or a purchase listener fires again.
- An Android purchase in the pending state that is neither granted nor finished.
- Code using RevenueCat (`Purchases`), Adapty, Qonversion or a similar SDK that finishes transactions itself.
- A file that only starts a purchase and hands the result to code not shown.
- Code that reads purchases the user already owns, such as a restore button or a refresh on launch (`getAvailablePurchases`, `Transaction.currentEntitlements`, `AppStore.sync`), to apply an entitlement, when new purchases are finished elsewhere, for example in the purchase listener. Reading an owned purchase is not delivering a new transaction. Report it only if the code shows it is handling purchases that were never finished or acknowledged.
- Correct order: verify, deliver, then finish.
- Whether the consumable flag is right, and whether an app listens to `Transaction.updates` at all. Those are other questions.

## Severity

- high: the affected path is a successful purchase, so a paying user is affected.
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
