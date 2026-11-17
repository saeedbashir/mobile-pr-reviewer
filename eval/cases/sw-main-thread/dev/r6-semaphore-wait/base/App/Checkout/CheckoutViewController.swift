import UIKit

final class CheckoutViewController: UIViewController {
    @IBOutlet private var payButton: UIButton!
    @IBOutlet private var totalLabel: UILabel!
    var cart: Cart!
    private let api = PaymentsAPI()

    @IBAction private func payTapped() {
        payButton.isEnabled = false
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
