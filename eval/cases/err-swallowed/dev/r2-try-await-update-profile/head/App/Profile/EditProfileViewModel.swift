import Foundation

@MainActor
final class EditProfileViewModel: ObservableObject {
    @Published var displayName = ""
    @Published var bio = ""
    @Published var isEditing = true
    private let api: ProfileAPI

    init(api: ProfileAPI) {
        self.api = api
    }

    func cancel() {
        isEditing = false
    }

    func save() {
        Task {
            let update = ProfileUpdate(displayName: displayName, bio: bio)
            try? await api.updateProfile(update)
            isEditing = false
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
