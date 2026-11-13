import StoreKit

final class FamilyStoreObserver: NSObject, SKPaymentTransactionObserver {
    var onPending: (() -> Void)?

    func paymentQueue(_ queue: SKPaymentQueue, updatedTransactions transactions: [SKPaymentTransaction]) {
        for transaction in transactions {
            switch transaction.transactionState {
            case .purchased, .restored:
                Entitlements.shared.unlock(transaction.payment.productIdentifier)
                queue.finishTransaction(transaction)
            case .failed:
                queue.finishTransaction(transaction)
            case .deferred:
                onPending?()
            case .purchasing:
                break
            @unknown default:
                break
            }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
