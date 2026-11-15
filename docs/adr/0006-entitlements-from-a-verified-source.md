# ADR 6: An entitlement comes from a verified source

> **Draft** written from the plan and the evidence so far. The plan (section 8) says the owner writes every decision record: rewrite the argument and the rejected options in your own words before release.

Status: proposed, 15 November 2026. This is the owner's own judgement from building purchases on client and server, and must be rewritten by the owner.

## Context

The PDF's first wording was "never trust the client". That is too absolute. StoreKit 2 verifies transactions on the device, and RevenueCat-style SDKs return verified entitlements.

## Decision

A paid feature is unlocked from a verified source, never from the raw purchase callback. Verified sources are:

- a StoreKit 2 `.verified` result or `Transaction.currentEntitlements`;
- an SDK's entitlement object;
- a server check through the App Store Server API or the Play Developer API.

Server verification is the default when accounts span platforms.

## Related points the record should cover

- **Revocation and refunds.** `Transaction.updates` also delivers revocations, and an entitlement must be withdrawn on them.
- **The legacy receipt endpoint.** `verifyReceipt` is deprecated; use the App Store Server API.
- **Finishing.** A transaction is finished only after delivery. That is rule IAP-TXN-LIFECYCLE.
- **Restores.** A restore reads already-owned purchases. It is not the delivery of a new transaction. This was added after the first real-code round.

## Consequences

- **The rule that enforces this is deferred.** It is IAP-UNVERIFIED-UNLOCK, and it needs the cross-file pass (ADR 9). This record still states the judgement the purchase rules are written around.
