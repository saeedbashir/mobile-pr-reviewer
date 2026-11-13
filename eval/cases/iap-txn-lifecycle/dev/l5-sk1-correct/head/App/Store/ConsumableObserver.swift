import StoreKit

final class ConsumableObserver: NSObject, SKPaymentTransactionObserver {
    private let wallet: Wallet

    init(wallet: Wallet) {
        self.wallet = wallet
    }

    func paymentQueue(_ queue: SKPaymentQueue, updatedTransactions transactions: [SKPaymentTransaction]) {
        for transaction in transactions {
            switch transaction.transactionState {
            case .purchased:
                wallet.add(transaction.payment.productIdentifier)
                queue.finishTransaction(transaction)
            case .failed:
                queue.finishTransaction(transaction)
            case .restored, .purchasing, .deferred:
                break
            @unknown default:
                break
            }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
