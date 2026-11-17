import UIKit

final class StoreMapViewController: UIViewController {
    private let locator: StoreLocator
    private var updatesTask: Task<Void, Never>?

    init(locator: StoreLocator) {
        self.locator = locator
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError() }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        updatesTask = Task {
            for await stores in locator.nearbyStores() {
                show(stores)
            }
        }
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        updatesTask?.cancel()
        updatesTask = nil
    }

    private func show(_ stores: [Store]) {
        title = "\(stores.count) stores nearby"
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
