import UIKit

@MainActor
final class SessionRefresher {
    private let api: SessionAPI
    private var task: Task<Void, Never>?

    init(api: SessionAPI) {
        self.api = api
    }

    func start() {
        task = Task { [weak self] in
            for await _ in NotificationCenter.default.notifications(named: UIApplication.willEnterForegroundNotification) {
                guard let self else { return }
                await self.refresh()
            }
        }
    }

    private func refresh() async {
        try? await api.refreshToken()
    }

    deinit {
        task?.cancel()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
