import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    private let badge = BadgeController()

    func applicationDidBecomeActive(_ application: UIApplication) {
        badge.update()
        _ = NotificationCenter.default.addObserver(forName: .syncDidFinish, object: nil, queue: .main) { [weak self] _ in
            self?.badge.update()
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
