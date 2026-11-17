import Foundation

@MainActor
final class ProfileViewModel: ObservableObject {
    @Published private(set) var profile: Profile?
    private let api: ProfileAPI
    private var loadTask: Task<Void, Never>?

    init(api: ProfileAPI) {
        self.api = api
    }

    func load() {
        loadTask?.cancel()
        loadTask = Task {
            profile = try? await api.fetchProfile()
        }
    }

    deinit {
        loadTask?.cancel()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
