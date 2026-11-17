import RevenueCat
import StoreKit

final class StoreService {
    private let entitlements: EntitlementStore

    init(entitlements: EntitlementStore) {
        self.entitlements = entitlements
        Purchases.configure(withAPIKey: Secrets.revenueCatKey)
    }

    func buy(_ product: Product) async throws {
        let result = try await Purchases.shared.purchase(product: StoreProduct(sk2Product: product))
        if result.customerInfo.entitlements["pro"]?.isActive == true {
            entitlements.unlock(product.id)
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
