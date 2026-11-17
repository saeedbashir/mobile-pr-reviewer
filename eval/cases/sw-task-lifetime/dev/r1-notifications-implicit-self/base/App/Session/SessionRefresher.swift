import UIKit

@MainActor
final class SessionRefresher {
    private let api: SessionAPI
    private var task: Task<Void, Never>?
    private(set) var lastRefresh: Date?

    init(api: SessionAPI) {
        self.api = api
    }

    func start() {
    }

    private func refresh() async {
        try? await api.refreshToken()
        lastRefresh = Date()
    }

    deinit {
        task?.cancel()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
