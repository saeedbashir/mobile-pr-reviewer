import UIKit

final class OrderHistoryViewController: UIViewController {
    @IBOutlet private var tableView: UITableView!
    @IBOutlet private var summaryLabel: UILabel!
    private var orders: [Order] = []
    private let api = OrdersAPI()

    override func viewDidLoad() {
        super.viewDidLoad()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
