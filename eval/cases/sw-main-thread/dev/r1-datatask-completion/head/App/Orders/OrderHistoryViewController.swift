import UIKit

final class OrderHistoryViewController: UIViewController {
    @IBOutlet private var tableView: UITableView!
    @IBOutlet private var summaryLabel: UILabel!
    private var orders: [Order] = []
    private let api = OrdersAPI()

    override func viewDidLoad() {
        super.viewDidLoad()
        loadOrders()
    }

    private func loadOrders() {
        URLSession.shared.dataTask(with: api.ordersURL) { [weak self] data, _, error in
            guard let self, let data, error == nil else { return }
            let decoded = (try? JSONDecoder().decode([Order].self, from: data)) ?? []
            self.orders = decoded
            self.summaryLabel.text = "\(decoded.count) orders"
            self.tableView.reloadData()
        }.resume()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
