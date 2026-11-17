struct FeedFormatter {
    func title(_ count: Int) -> String {
        return count == 1 ? "1 item" : "\(count) items"
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
