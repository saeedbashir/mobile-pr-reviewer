import UIKit

final class WaveformView: UIView {
    private var link: CADisplayLink?
    private var phase: CGFloat = 0

    func startAnimating() {
        link = CADisplayLink(target: self, selector: #selector(step))
        link?.add(to: .main, forMode: .common)
    }

    @objc private func step() {
        phase += 0.1
        setNeedsDisplay()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
