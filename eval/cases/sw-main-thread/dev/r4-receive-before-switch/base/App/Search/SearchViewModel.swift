import Combine
import Foundation

final class SearchViewModel: ObservableObject {
    @Published var query = ""
    @Published private(set) var results: [SearchResult] = []
    private var cancellables = Set<AnyCancellable>()
    private let api: SearchAPI

    init(api: SearchAPI) {
        self.api = api
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
