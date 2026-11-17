import UIKit

final class OrderDetailViewController: UIViewController {
    @IBOutlet private var statusLabel: UILabel!
    @IBOutlet private var spinner: UIActivityIndicatorView!
    var orderID: String!
    private let api = OrdersAPI()

    override func viewDidLoad() {
        super.viewDidLoad()
        statusLabel.text = nil
        spinner.startAnimating()
        URLSession.shared.dataTask(with: api.orderURL(orderID)) { [weak self] data, _, _ in
            let order = data.flatMap { try? JSONDecoder().decode(Order.self, from: $0) }
            DispatchQueue.main.async {
                self?.spinner.stopAnimating()
                self?.statusLabel.text = order?.statusText ?? "Unavailable"
            }
        }.resume()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
