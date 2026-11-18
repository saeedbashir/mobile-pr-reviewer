import SwiftUI

@MainActor
final class PlayerModel: ObservableObject {
    @Published var isPlaying = false
    @Published var trackTitle = ""
    init(trackTitle: String = "") { self.trackTitle = trackTitle }
}

@MainActor
final class PlayerQueue: ObservableObject {
    @Published private(set) var current = PlayerModel()
    func next(title: String) { current = PlayerModel(trackTitle: title) }
}

struct PlayerScreen: View {
    @StateObject private var queue = PlayerQueue()

    var body: some View {
        VStack {
            Text(queue.current.trackTitle)
            PlayerControls(player: queue.current)
            Button("Next") { queue.next(title: "Up next") }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
