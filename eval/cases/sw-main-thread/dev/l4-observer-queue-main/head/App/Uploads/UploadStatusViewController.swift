import UIKit

final class UploadStatusViewController: UIViewController {
    @IBOutlet private var countLabel: UILabel!
    private var queueToken: NSObjectProtocol?

    override func viewDidLoad() {
        super.viewDidLoad()
        countLabel.text = "No uploads"
        queueToken = NotificationCenter.default.addObserver(
            forName: .uploadQueueDidChange, object: nil, queue: .main
        ) { [weak self] note in
            let count = note.userInfo?["count"] as? Int ?? 0
            self?.countLabel.text = "\(count) pending"
        }
    }

    deinit {
        queueToken.map(NotificationCenter.default.removeObserver)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
