import UIKit

final class OrderDetailViewController: UIViewController {
    @IBOutlet private var statusLabel: UILabel!
    @IBOutlet private var spinner: UIActivityIndicatorView!
    var orderID: String!
    private let api = OrdersAPI()

    override func viewDidLoad() {
        super.viewDidLoad()
        statusLabel.text = nil
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
