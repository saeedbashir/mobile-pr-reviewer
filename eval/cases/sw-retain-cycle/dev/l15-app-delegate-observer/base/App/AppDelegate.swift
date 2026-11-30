import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    private let catalog = CatalogService()

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        catalog.load()
        return true
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
