import Combine

final class PlaybackMonitor {
    private var cancellables = Set<AnyCancellable>()
    private(set) var position: Double = 0

    init(clock: AnyPublisher<Double, Never>) {
        clock
            .sink(receiveValue: self.handle)
            .store(in: &cancellables)
    }

    private func handle(_ time: Double) {
        position = time
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
