import UIKit

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let router = Router()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = router.rootViewController
        router.onDeepLink = { url in
            self.open(url)
        }
        window?.makeKeyAndVisible()
    }

    private func open(_ url: URL) {
        window?.rootViewController?.present(WebViewController(url: url), animated: true)
    }
}

final class Router {
    let rootViewController = UINavigationController()
    var onDeepLink: ((URL) -> Void)?
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
