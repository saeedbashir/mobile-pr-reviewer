import Foundation
import Combine

final class ProfileViewModel: ObservableObject {
    @Published private(set) var name = ""
    @Published private(set) var isOnline = false

    private let api: ProfileAPI
    private var presenceObserver: NSObjectProtocol?
    private var refreshTimer: Timer?

    init(api: ProfileAPI) {
        self.api = api

        // Refresh when the app comes back to the foreground.
        presenceObserver = NotificationCenter.default.addObserver(
            forName: .presenceChanged, object: nil, queue: .main
        ) { note in
            self.isOnline = (note.userInfo?["online"] as? Bool) ?? false
            self.reload()
        }

        // Poll every minute while the screen is open.
        refreshTimer = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] _ in
            self?.reload()
        }
    }

    deinit {
        refreshTimer?.invalidate()
        if let presenceObserver { NotificationCenter.default.removeObserver(presenceObserver) }
    }

    func reload() {
        Task { @MainActor in
            name = (try? await api.fetchName()) ?? ""
        }
    }
}

extension Notification.Name {
    static let presenceChanged = Notification.Name("presenceChanged")
}

protocol ProfileAPI {
    func fetchName() async throws -> String
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
