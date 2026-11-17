import Foundation

final class FeedCache {
    private let url: URL

    init(directory: URL) {
        url = directory.appendingPathComponent("feed.json")
    }

    func cachedItems() -> [FeedItem] {
        guard let data = try? Data(contentsOf: url) else {
            return []
        }
        return (try? JSONDecoder().decode([FeedItem].self, from: data)) ?? []
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
