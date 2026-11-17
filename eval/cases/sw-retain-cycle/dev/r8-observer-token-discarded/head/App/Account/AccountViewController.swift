import UIKit

final class AccountViewController: UIViewController {
    private let viewModel: AccountViewModel

    init(viewModel: AccountViewModel) {
        self.viewModel = viewModel
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        viewModel.refresh()
        _ = NotificationCenter.default.addObserver(forName: .userDidLogout, object: nil, queue: .main) { [weak self] _ in
            self?.reset()
        }
    }

    private func reset() {
        viewModel.clear()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
