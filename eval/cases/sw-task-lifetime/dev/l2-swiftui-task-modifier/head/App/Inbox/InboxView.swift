import SwiftUI

struct InboxView: View {
    @StateObject var model: InboxModel

    var body: some View {
        List(model.threads) { thread in
            Text(thread.subject)
        }
        .task {
            for await _ in NotificationCenter.default.notifications(named: UIApplication.didBecomeActiveNotification) {
                await model.reload()
            }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
