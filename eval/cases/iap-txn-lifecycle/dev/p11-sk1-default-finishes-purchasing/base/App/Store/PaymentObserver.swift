import StoreKit

final class PaymentObserver: NSObject, SKPaymentTransactionObserver {
    private let store: EntitlementStore

    init(store: EntitlementStore) {
        self.store = store
    }

    func paymentQueue(_ queue: SKPaymentQueue, updatedTransactions transactions: [SKPaymentTransaction]) {
        for t in transactions {
            switch t.transactionState {
            case .purchased, .restored:
                deliver(t)
                queue.finishTransaction(t)
            case .failed:
                queue.finishTransaction(t)
            case .purchasing, .deferred:
                break
            @unknown default:
                break
            }
        }
    }

    private func deliver(_ t: SKPaymentTransaction) {
        store.unlock(t.payment.productIdentifier)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
