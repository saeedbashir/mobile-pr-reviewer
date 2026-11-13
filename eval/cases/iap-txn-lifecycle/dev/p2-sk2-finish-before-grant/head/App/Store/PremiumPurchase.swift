import StoreKit

final class PremiumPurchase {
    private let api: BillingAPI

    init(api: BillingAPI) {
        self.api = api
    }

    func complete(_ verification: VerificationResult<Transaction>) async {
        guard case .verified(let transaction) = verification else { return }
        await transaction.finish()
        try? await api.grant(transaction.productID, originalID: transaction.originalID)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
