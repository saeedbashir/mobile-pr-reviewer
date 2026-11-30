import UIKit

final class FilterViewController: UIViewController {
    private let panel = FilterPanel()
    private var selection = FilterSelection()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.addSubview(panel)
        panel.observeChanges { selection in
            self.apply(selection)
        }
    }

    private func apply(_ newSelection: FilterSelection) {
        selection = newSelection
        view.setNeedsLayout()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
