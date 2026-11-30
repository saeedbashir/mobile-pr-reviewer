import Foundation

/// Records basket changes for the audit trail.
final class BasketAuditMiddleware {
    private let trail: AuditTrail

    init(trail: AuditTrail) {
        self.trail = trail
    }

    private func record(_ action: BasketAction, itemCount: Int) {
        trail.write("\(action) (\(itemCount) items)")
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
