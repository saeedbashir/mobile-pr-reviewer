import Combine

final class BadgeViewModel {
    var count = 0
    private var cancellables = Set<AnyCancellable>()

    init(source: AnyPublisher<Int, Never>) {
        source
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
