import Combine

final class SettingsViewModel {
    var theme = "light"
    var changes = 0
    private var cancellables = Set<AnyCancellable>()
    private let store: SettingsStore

    init(store: SettingsStore) {
        self.store = store
        store.themePublisher
            .sink { [weak self] value in
                self?.theme = value
            }
            .store(in: &cancellables)
        store.savedPublisher
            .sink { _ in
                self.changes += 1
            }
            .store(in: &cancellables)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
