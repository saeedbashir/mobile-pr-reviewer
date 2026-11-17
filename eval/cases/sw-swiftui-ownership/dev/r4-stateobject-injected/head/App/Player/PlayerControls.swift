import SwiftUI

struct PlayerControls: View {
    @StateObject var player: PlayerModel

    init(player: PlayerModel) {
        _player = StateObject(wrappedValue: player)
    }

    var body: some View {
        Button(player.isPlaying ? "Pause" : "Play") {
            player.isPlaying.toggle()
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
