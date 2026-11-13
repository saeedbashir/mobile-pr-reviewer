import UIKit

final class MiniPlayerView: UIView {
    var expanded = false

    func toggle() {
        expanded.toggle()
        UIView.animate(withDuration: 0.25) {
            self.alpha = self.expanded ? 1 : 0.6
            self.layoutIfNeeded()
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
