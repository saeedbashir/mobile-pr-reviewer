import Combine

final class ProfileHeaderModel {
    var name = ""
    private var cancellables = Set<AnyCancellable>()

    init(defaultName: String) {
        Just(defaultName)
            .assign(to: \.name, on: self)
            .store(in: &cancellables)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
