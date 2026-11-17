import UIKit

final class EpisodeDownloadViewController: UIViewController {
    @IBOutlet private var progressView: UIProgressView!
    @IBOutlet private var statusLabel: UILabel!
    var episodeURL: URL!

    @IBAction private func downloadTapped() {
        statusLabel.text = "Downloading..."
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
