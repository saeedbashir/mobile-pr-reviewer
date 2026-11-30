import Foundation

final class ProfileStore {
    private let client: ProfileClient
    private var token: NSObjectProtocol?
    private(set) var profile: Profile?

    init(client: ProfileClient) {
        self.client = client
    }

    deinit {
        if let token { NotificationCenter.default.removeObserver(token) }
    }

    private func reload() {
        profile = client.cachedProfile()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
