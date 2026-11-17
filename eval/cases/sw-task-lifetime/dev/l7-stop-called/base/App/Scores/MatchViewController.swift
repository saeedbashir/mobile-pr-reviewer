import UIKit

final class MatchViewController: UIViewController {
    private let scores: LiveScoreService
    private let matchID: String

    init(scores: LiveScoreService, matchID: String) {
        self.scores = scores
        self.matchID = matchID
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError() }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
