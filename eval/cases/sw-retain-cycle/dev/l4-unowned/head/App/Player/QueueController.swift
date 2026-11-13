final class QueueController {
    private let queue = PlaybackQueue()
    private(set) var current: Track?

    init() {
        queue.onAdvance = { [unowned self] track in
            self.current = track
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
