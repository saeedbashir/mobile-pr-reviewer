import SwiftUI

final class NowPlaying: ObservableObject {
    @Published var title = ""
    @Published var isPlaying = false
}

struct MiniPlayer: View {
    @ObservedObject var nowPlaying: NowPlaying

    var body: some View {
        HStack {
            Text(nowPlaying.title)
            Spacer()
            Button(nowPlaying.isPlaying ? "Pause" : "Play") {
                nowPlaying.isPlaying.toggle()
            }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
