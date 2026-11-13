import StoreKit

final class EntitlementSync {
    private var task: Task<Void, Never>?
    private let entitlements: EntitlementStore

    init(entitlements: EntitlementStore) {
        self.entitlements = entitlements
    }

    func start() {
        task = Task {
            for await update in Transaction.updates {
                guard case .verified(let transaction) = update else { continue }
                entitlements.unlock(transaction.productID)
                await transaction.finish()
            }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
