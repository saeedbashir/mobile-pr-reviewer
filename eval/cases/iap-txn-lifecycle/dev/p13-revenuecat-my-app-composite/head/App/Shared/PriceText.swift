import Foundation

enum PriceText {
    static func monthly(_ price: String) -> String {
        return "\(price) per month"
    }

    static func yearly(_ price: String) -> String {
        return "\(price) per year"
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
