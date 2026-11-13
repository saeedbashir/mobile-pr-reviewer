import Combine

final class FeedTitleModel: ObservableObject {
    @Published var title = ""

    init(source: AnyPublisher<String, Never>) {
        source
            .map { $0.uppercased() }
            .assign(to: &$title)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
