import Combine
import Foundation

final class SearchViewModel {
    @Published var query = ""
    private(set) var results: [String] = []
    private let service: SearchService
    private var cancellables = Set<AnyCancellable>()

    init(service: SearchService) {
        self.service = service
        $query
            .debounce(for: .milliseconds(300), scheduler: DispatchQueue.main)
            .removeDuplicates()
            .sink { value in
                Task { [weak self] in
                    await self?.reload(value)
                }
            }
            .store(in: &cancellables)
    }

    func reload(_ query: String) async {
        results = (try? await service.search(query)) ?? []
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
