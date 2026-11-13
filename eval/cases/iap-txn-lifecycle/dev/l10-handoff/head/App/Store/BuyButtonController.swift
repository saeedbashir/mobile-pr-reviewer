import StoreKit

final class BuyButtonController {
    private let processor: PurchaseProcessor

    init(processor: PurchaseProcessor) {
        self.processor = processor
    }

    func buy(_ product: Product) async throws {
        let result = try await product.purchase()
        await processor.process(result)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
