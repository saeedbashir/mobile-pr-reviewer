import UIKit

final class WorkoutViewController: UIViewController {
    private let elapsedLabel = UILabel()
    private var elapsed = 0

    override func viewDidLoad() {
        super.viewDidLoad()
        view.addSubview(elapsedLabel)
    }

    private func tick() {
        elapsed += 1
        elapsedLabel.text = "\(elapsed)s"
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
