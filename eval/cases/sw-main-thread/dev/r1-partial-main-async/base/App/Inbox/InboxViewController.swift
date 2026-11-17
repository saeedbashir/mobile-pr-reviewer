import UIKit

final class InboxViewController: UITableViewController {
    private var threads: [MessageThread] = []
    private let api = InboxAPI()

    override func viewDidLoad() {
        super.viewDidLoad()
        refreshControl = UIRefreshControl()
        refreshControl?.addTarget(self, action: #selector(refresh), for: .valueChanged)
    }

    @objc private func refresh() {
        threads = InboxCache.load()
        tableView.reloadData()
        refreshControl?.endRefreshing()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
