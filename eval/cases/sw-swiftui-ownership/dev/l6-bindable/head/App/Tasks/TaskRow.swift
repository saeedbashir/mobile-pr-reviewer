import SwiftUI
import Observation

@Observable
final class TaskItem {
    var title: String
    var done = false

    init(title: String) {
        self.title = title
    }
}

struct TaskRow: View {
    @Bindable var task: TaskItem

    var body: some View {
        Toggle(task.title, isOn: $task.done)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
