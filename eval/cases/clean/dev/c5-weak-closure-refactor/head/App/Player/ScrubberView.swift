import UIKit

final class ScrubberView: UIView {
    var onSeek: ((Double) -> Void)?
    private(set) var value: Double = 0

    func set(_ v: Double) {
        value = v
        onSeek?(v)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
