import UIKit

final class OnboardingCoordinator {
    private let navigationController: UINavigationController

    init(navigationController: UINavigationController) {
        self.navigationController = navigationController
    }

    func start() {
        navigationController.setViewControllers([OnboardingViewController()], animated: false)
        var token: NSObjectProtocol?
        token = NotificationCenter.default.addObserver(forName: .didFinishOnboarding, object: nil, queue: .main) { [weak self] _ in
            self?.showHome()
            if let token {
                NotificationCenter.default.removeObserver(token)
            }
        }
    }

    private func showHome() {
        navigationController.setViewControllers([HomeViewController()], animated: true)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
