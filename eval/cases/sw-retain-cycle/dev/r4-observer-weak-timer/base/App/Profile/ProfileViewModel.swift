import Foundation
import Combine

final class ProfileViewModel: ObservableObject {
    @Published private(set) var name = ""
    @Published private(set) var isOnline = false

    private let api: ProfileAPI

    init(api: ProfileAPI) {
        self.api = api
    }

    func reload() {
        Task { @MainActor in
            name = (try? await api.fetchName()) ?? ""
        }
    }
}

protocol ProfileAPI {
    func fetchName() async throws -> String
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
