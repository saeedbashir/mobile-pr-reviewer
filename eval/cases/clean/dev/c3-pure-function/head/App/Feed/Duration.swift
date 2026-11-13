import Foundation

enum Duration {
    static func minutes(_ seconds: Int) -> String {
        "\(seconds / 60) min"
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
