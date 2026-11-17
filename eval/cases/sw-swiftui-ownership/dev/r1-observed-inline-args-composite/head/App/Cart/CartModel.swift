import Foundation

struct CartLine: Identifiable {
    let id: String
    let name: String
    let cents: Int
}

final class CartStore {
    static let shared = CartStore()
    func fetch() async -> [CartLine] { [] }
}

@MainActor
final class CartModel: ObservableObject {
    @Published private(set) var lines: [CartLine] = []
    private let store: CartStore

    init(store: CartStore) {
        self.store = store
    }

    func load() async {
        lines = await store.fetch()
    }

    func remove(at offsets: IndexSet) {
        lines.remove(atOffsets: offsets)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
