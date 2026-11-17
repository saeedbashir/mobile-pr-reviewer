import Foundation

final class UploadQueue {
    static let shared = UploadQueue()
    private let queue = DispatchQueue(label: "uploads")
    private var pending: [URL] = []

    func enqueue(_ file: URL) {
        queue.async {
            self.pending.append(file)
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
