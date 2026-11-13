import StoreKit

final class StoreKitPurchaser {
    private let entitlements: EntitlementStore

    init(entitlements: EntitlementStore) {
        self.entitlements = entitlements
    }

    func buy(_ product: Product) async throws {
        let result = try await product.purchase()
        guard case .success(let verification) = result,
              case .verified(let transaction) = verification else { return }
        entitlements.unlock(transaction.productID)
        await transaction.finish()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
