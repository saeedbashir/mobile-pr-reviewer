import UIKit

final class CheckoutViewController: UIViewController {
    @IBOutlet private var payButton: UIButton!
    @IBOutlet private var totalLabel: UILabel!
    var cart: Cart!
    private let api = PaymentsAPI()

    @IBAction private func payTapped() {
        payButton.isEnabled = false
        var approved = false
        let semaphore = DispatchSemaphore(value: 0)
        URLSession.shared.dataTask(with: api.authorizeRequest(for: cart)) { data, _, _ in
            approved = data.map(PaymentsAPI.isApproved) ?? false
            semaphore.signal()
        }.resume()
        semaphore.wait()
        payButton.isEnabled = !approved
        totalLabel.text = approved ? "Paid" : "Payment declined"
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
