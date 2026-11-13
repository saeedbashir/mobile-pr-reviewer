import Combine

final class ProfileViewModel: ObservableObject {
    @Published var name = ""
    private var cancellables = Set<AnyCancellable>()
    private let service: UserService

    init(service: UserService) {
        self.service = service
    }

    func bind() {
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
