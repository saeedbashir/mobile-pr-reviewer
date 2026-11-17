import UIKit

final class SyncStatusViewController: UIViewController {
    @IBOutlet private var statusLabel: UILabel!
    @IBOutlet private var syncButton: UIButton!
    private var syncToken: NSObjectProtocol?

    override func viewDidLoad() {
        super.viewDidLoad()
        syncToken = NotificationCenter.default.addObserver(
            forName: .syncDidFinish, object: nil, queue: nil
        ) { [weak self] _ in
            self?.statusLabel.text = "Synced just now"
            self?.syncButton.isEnabled = true
        }
    }

    @IBAction private func syncTapped() {
        syncButton.isEnabled = false
        SyncEngine.shared.sync()
    }

    deinit {
        syncToken.map(NotificationCenter.default.removeObserver)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
