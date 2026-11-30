import SwiftUI
import UIKit

final class EpisodeCell: UICollectionViewCell {
    private let progress = EpisodeProgress()

    func configure(title: String) {
        contentConfiguration = UIHostingConfiguration {
            EpisodeRow(
                title: title,
                progress: self.progress,
                onPlay: { [weak self] in self?.play() }
            )
        }
    }

    private func play() {
        progress.fraction = 0
    }
}

struct EpisodeRow: View {
    let title: String
    @ObservedObject var progress: EpisodeProgress
    let onPlay: () -> Void

    var body: some View {
        Button(title, action: onPlay)
        ProgressView(value: progress.fraction)
    }
}

final class EpisodeProgress: ObservableObject {
    @Published var fraction = 0.0
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
