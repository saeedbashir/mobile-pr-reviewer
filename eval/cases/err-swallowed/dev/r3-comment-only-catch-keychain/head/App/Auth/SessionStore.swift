import Foundation

final class SessionStore {
    private let keychain: KeychainStore
    private(set) var isSignedIn = false

    init(keychain: KeychainStore) {
        self.keychain = keychain
    }

    func didSignIn(with token: AuthToken) {
        do {
            try keychain.set(token.refreshToken, forKey: "refresh_token")
        } catch {
            // ignore
        }
        isSignedIn = true
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
