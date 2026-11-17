import Foundation

final class ExportUploader {
    private let api: ExportAPI

    init(api: ExportAPI) {
        self.api = api
    }

    func upload(_ export: ExportFile) async throws {
        try await api.upload(fileAt: export.temporaryURL)
        // The copy lives in the temporary directory; the system clears it if this fails.
        try? FileManager.default.removeItem(at: export.temporaryURL)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
