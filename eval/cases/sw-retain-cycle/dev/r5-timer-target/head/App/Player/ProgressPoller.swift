import UIKit

final class ProgressPoller: NSObject {
    private var timer: Timer?
    var onTick: (() -> Void)?

    func begin() {
        timer = Timer.scheduledTimer(timeInterval: 1, target: self, selector: #selector(tick), userInfo: nil, repeats: true)
    }

    @objc private func tick() {
        onTick?()
    }

    deinit {
        timer?.invalidate()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
