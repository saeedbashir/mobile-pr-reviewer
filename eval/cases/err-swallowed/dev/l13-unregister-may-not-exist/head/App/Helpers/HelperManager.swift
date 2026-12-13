import ServiceManagement

enum HelperItem: String, CaseIterable {
    case syncAgent = "com.example.sync-agent"
    case vpnAgent = "com.example.vpn-agent"

    var service: SMAppService { .loginItem(identifier: rawValue) }
}

final class HelperManager {
    func enable(_ items: Set<HelperItem>) throws {
        for item in items { try item.service.register() }
    }

    /// Called on uninstall with every item; some were never registered,
    /// and unregistering those throws, which is expected.
    func disableAll() {
        for item in HelperItem.allCases {
            try? item.service.unregister()
        }
    }
}
// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
