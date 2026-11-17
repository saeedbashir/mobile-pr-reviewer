import Combine
import Foundation

final class HeadlinesViewModel: ObservableObject {
    @Published private(set) var headlines: [Headline] = []
    private var cancellables = Set<AnyCancellable>()
    private let url: URL

    init(url: URL) {
        self.url = url
    }

    func load() {
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
