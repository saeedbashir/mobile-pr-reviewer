import StoreKit

@MainActor
final class RestorePurchasesViewModel: ObservableObject {
    @Published var isRestoring = false
    @Published var restored = false

    func restore() async {
        isRestoring = true
        defer { isRestoring = false }
        do {
            try await AppStore.sync()
        } catch {}
        restored = true
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
