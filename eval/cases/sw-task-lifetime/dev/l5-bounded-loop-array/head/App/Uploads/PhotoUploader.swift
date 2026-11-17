import Foundation

@MainActor
final class PhotoUploader: ObservableObject {
    @Published private(set) var uploaded = 0
    private let api: UploadAPI
    private var uploadTask: Task<Void, Never>?

    init(api: UploadAPI) {
        self.api = api
    }

    func upload(_ photos: [Photo]) {
        uploadTask = Task {
            for photo in photos {
                let ok = await api.upload(photo)
                if ok { uploaded += 1 }
            }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
