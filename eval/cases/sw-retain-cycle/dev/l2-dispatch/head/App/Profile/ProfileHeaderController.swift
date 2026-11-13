import UIKit

final class ProfileHeaderController: UIViewController {
    let nameLabel = UILabel()

    func show(name: String) {
        DispatchQueue.main.async {
            self.nameLabel.text = name
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
