import SwiftUI
import UIKit

final class CouponCell: UICollectionViewCell {
    private(set) var isRedeemed = false

    func configure(title: String) {
        contentConfiguration = UIHostingConfiguration {
            CouponRow(
                title: title,
                onRedeem: { self.redeem() }
            )
        }
    }

    private func redeem() {
        isRedeemed = true
    }
}

struct CouponRow: View {
    let title: String
    let onRedeem: () -> Void

    var body: some View {
        Button(title, action: onRedeem)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
