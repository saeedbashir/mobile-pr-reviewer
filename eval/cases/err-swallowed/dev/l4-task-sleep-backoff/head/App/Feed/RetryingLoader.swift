import Foundation

final class RetryingLoader {
    private let api: FeedAPI

    init(api: FeedAPI) {
        self.api = api
    }

    func load() async throws -> [FeedItem] {
        do {
            return try await api.feed()
        } catch {
            try? await Task.sleep(for: .seconds(1))
            return try await api.feed()
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
