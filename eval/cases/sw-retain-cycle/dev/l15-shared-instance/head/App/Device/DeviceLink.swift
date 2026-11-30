import Foundation

final class DeviceLinkMonitor {
    static let shared = DeviceLinkMonitor()

    private let link = DeviceLink()
    private var history: [DeviceLink.State] = []

    private init() {
        link.onStateChange = { state in
            self.history.append(state)
            self.publish()
        }
        link.open()
    }

    private func publish() {
        NotificationCenter.default.post(name: .deviceLinkChanged, object: history.last)
    }
}

final class DeviceLink {
    enum State { case open, closed }
    var onStateChange: ((State) -> Void)?

    func open() {
        onStateChange?(.open)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
