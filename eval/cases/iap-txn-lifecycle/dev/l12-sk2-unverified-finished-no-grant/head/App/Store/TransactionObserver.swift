import StoreKit
import os

final class TransactionObserver {
    private let log = Logger(subsystem: "app", category: "store")
    private let entitlements: EntitlementStore

    init(entitlements: EntitlementStore) {
        self.entitlements = entitlements
    }

    func listen() async {
        for await result in Transaction.updates {
            await handle(result)
        }
    }

    private func handle(_ result: VerificationResult<Transaction>) async {
        switch result {
        case .unverified(let t, let error):
            log.error("unverified \(t.id): \(error.localizedDescription)")
            await t.finish()
        case .verified(let t):
            await grant(t)
            await t.finish()
        }
    }

    private func grant(_ t: Transaction) async {
        await entitlements.unlock(t.productID)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
