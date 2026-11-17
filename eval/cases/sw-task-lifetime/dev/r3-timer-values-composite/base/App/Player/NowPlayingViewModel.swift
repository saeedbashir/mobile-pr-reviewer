import Foundation

@MainActor
final class NowPlayingViewModel: ObservableObject {
    @Published private(set) var elapsed: TimeInterval = 0
    private let player: AudioPlayer
    private var tickTask: Task<Void, Never>?

    init(player: AudioPlayer) {
        self.player = player
    }

    func play() {
        player.play()
    }

    deinit {
        tickTask?.cancel()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
