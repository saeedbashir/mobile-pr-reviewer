import UIKit

final class SettingsViewController: UIViewController {
    private let store: SettingsStore
    private let saveButton = UIButton(type: .system)

    init(store: SettingsStore) {
        self.store = store
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError() }

    @objc private func saveTapped() {
        saveButton.isEnabled = false
        Task {
            try? await store.save()
            saveButton.isEnabled = true
            navigationController?.popViewController(animated: true)
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
