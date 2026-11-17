import Combine

@MainActor
final class CartBadgeViewModel: ObservableObject {
    @Published private(set) var badge = ""
    private let cart: CartStore
    private var observeTask: Task<Void, Never>?

    init(cart: CartStore) {
        self.cart = cart
        observeTask = Task {
            for await items in cart.$items.values {
                badge = Self.text(for: items.count)
            }
        }
    }

    private static func text(for count: Int) -> String {
        count == 0 ? "" : "\(count)"
    }

    deinit {
        observeTask?.cancel()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
