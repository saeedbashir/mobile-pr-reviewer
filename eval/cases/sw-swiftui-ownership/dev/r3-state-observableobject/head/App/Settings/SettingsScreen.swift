import SwiftUI

final class SettingsStore: ObservableObject {
    @Published var notificationsOn = true
    @Published var fontScale = 1.0

    func reset() {
        notificationsOn = true
        fontScale = 1.0
    }
}

struct SettingsScreen: View {
    @State private var store = SettingsStore()

    var body: some View {
        Form {
            Toggle("Notifications", isOn: $store.notificationsOn)
            Text("Font scale \(store.fontScale, specifier: "%.1f")")
            Button("Reset") { store.reset() }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
