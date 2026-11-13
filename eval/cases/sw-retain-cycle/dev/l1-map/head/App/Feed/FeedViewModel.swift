final class FeedViewModel {
    var items: [Item] = []
    let prefix = "#"

    func titles() -> [String] {
        items.map { item in
            self.prefix + item.title
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
