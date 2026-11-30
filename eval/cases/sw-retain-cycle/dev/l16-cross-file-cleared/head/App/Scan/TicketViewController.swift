import UIKit

final class TicketViewController: UIViewController {
    private let scanner = TicketScanner()
    private let store = TicketStore()

    @objc private func didTapScan() {
        scanner.scan { code in
            self.lookUp(code)
        }
    }

    private func lookUp(_ code: String) {
        title = store.ticket(for: code)?.name
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
