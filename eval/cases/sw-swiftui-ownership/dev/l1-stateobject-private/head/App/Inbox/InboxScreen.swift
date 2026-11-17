import SwiftUI

@MainActor
final class InboxModel: ObservableObject {
    @Published private(set) var threads: [String] = []

    func refresh() async {
        threads = ["Welcome"]
    }
}

struct InboxScreen: View {
    @StateObject private var model = InboxModel()

    var body: some View {
        List(model.threads, id: \.self) { Text($0) }
            .refreshable { await model.refresh() }
            .task { await model.refresh() }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
