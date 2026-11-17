import RevenueCat
import StoreKit

final class StoreService {
    private let entitlements: EntitlementStore

    init(entitlements: EntitlementStore) {
        self.entitlements = entitlements
        Purchases.configure(
            with: .builder(withAPIKey: Secrets.revenueCatKey)
                .with(purchasesAreCompletedBy: .myApp, storeKitVersion: .storeKit2)
                .build()
        )
    }

    func buy(_ product: Product) async throws {
        let result = try await product.purchase()
        if case .success(.verified(let t)) = result {
            entitlements.unlock(t.productID)
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
