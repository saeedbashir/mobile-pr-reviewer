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
        URLSession.shared.dataTask(with: api.threadsURL) { [weak self] data, _, _ in
            guard let self else { return }
            let threads = data.flatMap { try? JSONDecoder().decode([MessageThread].self, from: $0) } ?? []
            self.refreshControl?.endRefreshing()
            DispatchQueue.main.async {
                self.threads = threads
                self.tableView.reloadData()
            }
        }.resume()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
