import UIKit

final class SyncStatusViewController: UIViewController {
    @IBOutlet private var statusLabel: UILabel!
    @IBOutlet private var syncButton: UIButton!

    override func viewDidLoad() {
        super.viewDidLoad()
    }

    @IBAction private func syncTapped() {
        syncButton.isEnabled = false
        SyncEngine.shared.sync()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
