import UIKit

final class EpisodeDownloadViewController: UIViewController, URLSessionDownloadDelegate {
    @IBOutlet private var progressView: UIProgressView!
    @IBOutlet private var statusLabel: UILabel!
    var episodeURL: URL!
    private lazy var session = URLSession(configuration: .default, delegate: self, delegateQueue: nil)

    @IBAction private func downloadTapped() {
        statusLabel.text = "Downloading..."
        session.downloadTask(with: episodeURL).resume()
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask,
                    didWriteData bytesWritten: Int64, totalBytesWritten: Int64,
                    totalBytesExpectedToWrite: Int64) {
        progressView.progress = Float(totalBytesWritten) / Float(totalBytesExpectedToWrite)
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask,
                    didFinishDownloadingTo location: URL) {
        try? FileManager.default.moveItem(at: location, to: EpisodeStore.localURL(for: episodeURL))
        statusLabel.text = "Downloaded"
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
