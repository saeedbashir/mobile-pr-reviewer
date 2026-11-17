import UIKit

final class OnboardingViewController: UIViewController {
    @IBOutlet private var titleLabel: UILabel!
    private var pages: [OnboardingPage] = OnboardingPage.defaults

    override func viewDidLoad() {
        super.viewDidLoad()
        let hasSeenIntro = UserDefaults.standard.bool(forKey: "hasSeenIntro")
        if let url = Bundle.main.url(forResource: "onboarding", withExtension: "json"),
           let data = try? Data(contentsOf: url) {
            pages = (try? JSONDecoder().decode([OnboardingPage].self, from: data)) ?? pages
        }
        titleLabel.text = hasSeenIntro ? pages.last?.title : pages.first?.title
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
