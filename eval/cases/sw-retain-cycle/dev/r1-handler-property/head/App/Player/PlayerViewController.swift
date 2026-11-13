import UIKit

final class PlayerViewController: UIViewController {
    private let player = PlayerController()

    override func viewDidLoad() {
        super.viewDidLoad()
        player.onFinish = {
            self.dismiss(animated: true)
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
