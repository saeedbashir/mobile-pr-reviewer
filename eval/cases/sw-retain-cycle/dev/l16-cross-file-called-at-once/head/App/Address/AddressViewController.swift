import UIKit

final class AddressViewController: UIViewController {
    private let validator = AddressValidator()
    private let errorLabel = UILabel()
    var form = AddressForm()

    @objc private func didTapSave() {
        validator.validate(form) { errors in
            self.show(errors)
        }
    }

    private func show(_ errors: [String]) {
        errorLabel.text = errors.joined(separator: "\n")
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
