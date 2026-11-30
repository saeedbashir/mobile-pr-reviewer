import UIKit

final class TaskListViewController: UIViewController, UITableViewDataSource {
    private let tableView = UITableView()
    private var tasks: [TaskItem] = []

    override func viewDidLoad() {
        super.viewDidLoad()
        tableView.dataSource = self
        tableView.register(TaskCell.self, forCellReuseIdentifier: "task")
        view.addSubview(tableView)
    }

    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        tasks.count
    }

    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: "task", for: indexPath) as! TaskCell
        let task = tasks[indexPath.row]
        cell.configure(task: task, onToggle: {
            self.toggle(task)
        })
        return cell
    }

    private func toggle(_ task: TaskItem) {
        task.isDone.toggle()
        tableView.reloadData()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
