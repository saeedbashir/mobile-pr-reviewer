import Foundation

@MainActor
final class SessionStore: ObservableObject {
    @Published private(set) var isSignedIn = false
    private var refreshToken: String?
    private let api: AuthAPI
    private let keychain: Keychain

    init(api: AuthAPI, keychain: Keychain) {
        self.api = api
        self.keychain = keychain
    }

    func signOut() async {
        let token = refreshToken
        isSignedIn = false
        refreshToken = nil
        do { try keychain.removeSession() } catch { print("keychain: \(error)") }
        // Local sign-out is done first; telling the server is best effort.
        if let token {
            try? await api.revoke(refreshToken: token)
        }
    }
}
// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
