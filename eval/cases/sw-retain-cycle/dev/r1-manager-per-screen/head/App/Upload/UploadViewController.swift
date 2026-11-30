import UIKit

final class UploadManager {
    private(set) var progress = 0.0
    private let queue = UploadQueue()

    func start(_ files: [URL]) {
        queue.onProgress = { fraction in
            self.progress = fraction
        }
        queue.add(files)
    }
}

final class UploadQueue {
    var onProgress: ((Double) -> Void)?

    func add(_ files: [URL]) {
        onProgress?(0)
    }
}

final class UploadViewController: UIViewController {
    private let manager = UploadManager()
    var files: [URL] = []

    override func viewDidLoad() {
        super.viewDidLoad()
        manager.start(files)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
