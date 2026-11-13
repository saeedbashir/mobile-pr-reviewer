import StoreKit

final class DownloadableContentObserver: NSObject, SKPaymentTransactionObserver {
    private let downloader: ContentDownloader

    init(downloader: ContentDownloader) {
        self.downloader = downloader
    }

    func paymentQueue(_ queue: SKPaymentQueue, updatedTransactions transactions: [SKPaymentTransaction]) {
        for transaction in transactions where transaction.transactionState == .purchased {
            downloader.fetch(transaction.payment.productIdentifier) { success in
                guard success else { return }
                queue.finishTransaction(transaction)
            }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
