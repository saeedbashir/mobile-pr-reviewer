import Combine
import Foundation

final class NewsFeedViewModel: ObservableObject {
    @Published private(set) var articles: [Article] = []
    @Published private(set) var isLoading = false
    private var cancellables = Set<AnyCancellable>()
    private let feedURL: URL

    init(feedURL: URL) {
        self.feedURL = feedURL
    }

    func refresh() {
        isLoading = true
        URLSession.shared.dataTaskPublisher(for: feedURL)
            .map(\.data)
            .decode(type: [Article].self, decoder: JSONDecoder())
            .replaceError(with: [])
            .sink { [weak self] articles in
                self?.articles = articles
                self?.isLoading = false
            }
            .store(in: &cancellables)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
