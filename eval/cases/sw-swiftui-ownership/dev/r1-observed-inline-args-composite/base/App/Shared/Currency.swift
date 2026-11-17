import Foundation

enum Currency {
    static func format(_ cents: Int) -> String {
        return "$\(cents / 100)"
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
