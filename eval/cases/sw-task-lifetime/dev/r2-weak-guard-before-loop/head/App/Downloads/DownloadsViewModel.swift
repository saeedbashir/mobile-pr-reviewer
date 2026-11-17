import Foundation

@MainActor
final class DownloadsViewModel: ObservableObject {
    @Published private(set) var progress: [String: Double] = [:]
    private let manager: DownloadManager
    private var eventsTask: Task<Void, Never>?

    init(manager: DownloadManager) {
        self.manager = manager
        eventsTask = Task { [weak self] in
            guard let self else { return }
            for await event in self.manager.events {
                self.handle(event)
            }
        }
    }

    private func handle(_ event: DownloadEvent) {
        progress[event.id] = event.fraction
    }

    deinit {
        eventsTask?.cancel()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
