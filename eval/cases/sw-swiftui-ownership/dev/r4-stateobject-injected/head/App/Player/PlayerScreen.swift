import SwiftUI

@MainActor
final class PlayerModel: ObservableObject {
    @Published var isPlaying = false
    @Published var trackTitle = ""
}

struct PlayerScreen: View {
    @StateObject private var player = PlayerModel()

    var body: some View {
        VStack {
            Text(player.trackTitle)
            PlayerControls(player: player)
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
