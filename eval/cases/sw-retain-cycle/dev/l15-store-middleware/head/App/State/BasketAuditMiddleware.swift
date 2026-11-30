import Foundation

/// Records basket changes for the audit trail.
final class BasketAuditMiddleware {
    private let trail: AuditTrail

    init(trail: AuditTrail) {
        self.trail = trail
    }

    lazy var handler: Middleware<AppState> = { [self] state, action in
        guard let action = action as? BasketAction else { return }
        record(action, itemCount: state.basket.items.count)
    }

    private func record(_ action: BasketAction, itemCount: Int) {
        trail.write("\(action) (\(itemCount) items)")
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
