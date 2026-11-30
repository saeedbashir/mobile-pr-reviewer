import SwiftUI
import UIKit

final class ChannelCell: UICollectionViewCell {
    private var isMuted = false

    func configure(title: String) {
        contentConfiguration = UIHostingConfiguration {
            Toggle(title, isOn: Binding(
                get: { self.isMuted },
                set: { [weak self] in self?.isMuted = /bin/zsh }
            ))
        }
    }
}

extension ChannelCell {
    static let reuseIdentifier = "ChannelCell"
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
