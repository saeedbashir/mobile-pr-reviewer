import Foundation
import Network

final class ReachabilityMonitor {
    private let monitor = NWPathMonitor()
    private(set) var isOnline = true

    func start() {
        monitor.pathUpdateHandler = { [weak self] path in
            DispatchQueue.main.async {
                self?.isOnline = path.status == .satisfied
            }
        }
        monitor.start(queue: DispatchQueue(label: "reachability"))
    }

    deinit {
        monitor.cancel()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
