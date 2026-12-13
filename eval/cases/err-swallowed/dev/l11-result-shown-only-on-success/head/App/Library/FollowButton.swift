import SwiftUI

@MainActor
final class LibraryStore: ObservableObject {
    @Published private(set) var followed: Set<String> = []
    private let api: LibraryAPI

    init(api: LibraryAPI) { self.api = api }

    func follow(_ id: String) async throws {
        try await api.follow(id)
        followed.insert(id)
    }
}

struct FollowButton: View {
    @ObservedObject var store: LibraryStore
    let id: String

    var body: some View {
        if store.followed.contains(id) {
            Text("Following")
        } else {
            Button("Follow") {
                Task { try? await store.follow(id) }
            }
        }
    }
}
// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
