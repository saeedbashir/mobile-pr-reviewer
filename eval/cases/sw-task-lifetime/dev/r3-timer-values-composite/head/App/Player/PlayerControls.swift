import SwiftUI

struct PlayerControls: View {
    let onPlay: () -> Void

    var body: some View {
        Button("Play", action: onPlay)
            .buttonStyle(.borderedProminent)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
