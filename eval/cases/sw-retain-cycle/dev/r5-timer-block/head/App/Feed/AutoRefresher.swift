import Foundation

final class AutoRefresher {
    private var timer: Timer?
    private let feed: FeedLoader

    init(feed: FeedLoader) {
        self.feed = feed
    }

    func start() {
        timer = Timer.scheduledTimer(withTimeInterval: 30, repeats: true) { _ in
            self.feed.reload()
        }
    }

    deinit {
        timer?.invalidate()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
