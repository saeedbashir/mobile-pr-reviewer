import UIKit

final class TaskCell: UITableViewCell {
    private let titleLabel = UILabel()
    private var toggleAction: (() -> Void)?

    func configure(task: TaskItem, onToggle: @escaping () -> Void) {
        titleLabel.text = task.title
        toggleAction = onToggle
    }

    @objc private func didTapCheckbox() {
        toggleAction?()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
