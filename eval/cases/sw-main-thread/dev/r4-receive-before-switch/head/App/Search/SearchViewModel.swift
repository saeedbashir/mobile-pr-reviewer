import Combine
import Foundation

final class SearchViewModel: ObservableObject {
    @Published var query = ""
    @Published private(set) var results: [SearchResult] = []
    private var cancellables = Set<AnyCancellable>()
    private let api: SearchAPI

    init(api: SearchAPI) {
        self.api = api
        $query
            .debounce(for: .milliseconds(300), scheduler: RunLoop.main)
            .removeDuplicates()
            .receive(on: DispatchQueue.main)
            .map { query in
                URLSession.shared.dataTaskPublisher(for: api.url(for: query))
                    .map(\.data)
                    .decode(type: [SearchResult].self, decoder: JSONDecoder())
                    .replaceError(with: [])
            }
            .switchToLatest()
            .sink { [weak self] results in
                self?.results = results
            }
            .store(in: &cancellables)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
