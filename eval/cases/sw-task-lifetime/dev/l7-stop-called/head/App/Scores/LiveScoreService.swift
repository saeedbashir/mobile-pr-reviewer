import Foundation

@MainActor
final class LiveScoreService: ObservableObject {
    @Published private(set) var score: Score?
    private let api: ScoresAPI
    private var pollTask: Task<Void, Never>?

    init(api: ScoresAPI) {
        self.api = api
    }

    func start(matchID: String) {
        pollTask?.cancel()
        pollTask = Task {
            while !Task.isCancelled {
                score = try? await api.score(for: matchID)
                try? await Task.sleep(for: .seconds(20))
            }
        }
    }

    func stop() {
        pollTask?.cancel()
        pollTask = nil
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
