import Foundation

final class AvatarUploader {
    private let client = UploadClient()
    private var progressHandler: ((Double) -> Void)?
    var lastProgress: Double = 0

    func start() {
        progressHandler = { value in
            self.lastProgress = value
        }
        client.progress = progressHandler
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
