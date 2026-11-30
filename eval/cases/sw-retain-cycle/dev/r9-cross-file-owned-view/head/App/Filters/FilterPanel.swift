import UIKit

final class FilterPanel: UIView {
    private var changeHandler: ((FilterSelection) -> Void)?

    func observeChanges(_ handler: @escaping (FilterSelection) -> Void) {
        changeHandler = handler
    }

    func select(_ selection: FilterSelection) {
        changeHandler?(selection)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
