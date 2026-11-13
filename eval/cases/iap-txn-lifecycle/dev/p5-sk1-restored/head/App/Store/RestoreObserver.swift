import StoreKit

final class RestoreObserver: NSObject, SKPaymentTransactionObserver {
    private let entitlements: EntitlementStore

    init(entitlements: EntitlementStore) {
        self.entitlements = entitlements
    }

    func paymentQueue(_ queue: SKPaymentQueue, updatedTransactions transactions: [SKPaymentTransaction]) {
        for transaction in transactions {
            switch transaction.transactionState {
            case .purchased:
                entitlements.unlock(transaction.payment.productIdentifier)
                queue.finishTransaction(transaction)
            case .restored:
                entitlements.unlock(transaction.payment.productIdentifier)
            case .failed:
                queue.finishTransaction(transaction)
            default:
                break
            }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
