import UIKit

final class ShareCoordinator {
    let presenter: UIViewController
    private let sharing = ShareService()

    init(presenter: UIViewController) {
        self.presenter = presenter
    }

    func share(_ item: Item) {
        sharing.share(item) { sheet in
            self.presenter.present(sheet, animated: true)
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
