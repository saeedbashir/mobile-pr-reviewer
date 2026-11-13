import StoreKit

final class ServerVerifiedPurchase {
    private let api: BillingAPI

    init(api: BillingAPI) {
        self.api = api
    }

    func handle(_ transaction: Transaction) async {
        guard await api.grant(transaction.productID, originalID: transaction.originalID) else {
            return
        }
        await transaction.finish()
    }

    func retryUnfinished() async {
        for await result in Transaction.unfinished {
            if case .verified(let transaction) = result {
                await handle(transaction)
            }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
