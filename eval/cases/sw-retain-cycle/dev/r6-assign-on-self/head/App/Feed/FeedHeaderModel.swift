import Combine

final class FeedHeaderModel {
    var subtitle = ""
    private var cancellables = Set<AnyCancellable>()

    init(counts: AnyPublisher<Int, Never>) {
        counts
            .map { "\($0) new" }
            .assign(to: \.subtitle, on: self)
            .store(in: &cancellables)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
