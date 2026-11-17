import Foundation

extension Notification.Name {
    static let syncDidFinish = Notification.Name("SyncEngine.syncDidFinish")
}

final class SyncEngine {
    static let shared = SyncEngine()
    private let queue = DispatchQueue(label: "sync.engine")

    func sync() {
        queue.async {
            self.uploadPending()
            NotificationCenter.default.post(name: .syncDidFinish, object: self)
        }
    }

    private func uploadPending() {
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
