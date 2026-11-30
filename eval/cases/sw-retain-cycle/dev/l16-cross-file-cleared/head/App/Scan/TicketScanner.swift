import Foundation

final class TicketScanner: ScanSessionDelegate {
    private let session = ScanSession()
    private var pending: ((String) -> Void)?

    init() {
        session.delegate = self
    }

    func scan(_ completion: @escaping (String) -> Void) {
        pending = completion
        session.start()
    }

    /// Called exactly once for each session, with an empty code if it is cancelled.
    func sessionDidFinish(code: String) {
        let completion = pending
        pending = nil
        completion?(code)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
