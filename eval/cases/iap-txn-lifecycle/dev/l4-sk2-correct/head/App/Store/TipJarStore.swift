import StoreKit

final class TipJarStore {
    var thanks = 0

    func tip(_ product: Product) async throws {
        let result = try await product.purchase()
        if case .success(.verified(let transaction)) = result {
            thanks += 1
            await transaction.finish()
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
