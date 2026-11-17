import Foundation

@MainActor
final class OrderStatusPoller: ObservableObject {
    @Published private(set) var status: OrderStatus = .pending
    private let api: OrdersAPI
    private let orderID: String
    private var pollTask: Task<Void, Never>?

    init(api: OrdersAPI, orderID: String) {
        self.api = api
        self.orderID = orderID
    }

    func start() {
        pollTask = Task {
            while !Task.isCancelled {
                if let latest = try? await api.status(for: orderID) {
                    status = latest
                }
                try? await Task.sleep(for: .seconds(15))
            }
        }
    }

    deinit {
        pollTask?.cancel()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
