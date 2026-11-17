import UIKit

final class OnboardingViewController: UIViewController {
    @IBOutlet private var titleLabel: UILabel!
    private var pages: [OnboardingPage] = OnboardingPage.defaults

    override func viewDidLoad() {
        super.viewDidLoad()
        titleLabel.text = pages.first?.title
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
