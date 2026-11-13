import AVFoundation

final class AudioSessionObserver {
    private var token: NSObjectProtocol?
    private(set) var interrupted = false

    func start() {
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
