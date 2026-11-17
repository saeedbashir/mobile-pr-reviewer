import Combine
import UIKit

final class FeedModel: ObservableObject {
    @Published private(set) var items: [String] = []
    func load() { items = ["First"] }
}

final class FeedViewController: UIViewController {
    var model = FeedModel()
    private var cancellables = Set<AnyCancellable>()

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Feed"
        model.$items
            .receive(on: DispatchQueue.main)
            .sink { [weak self] items in self?.title = "Feed (\(items.count))" }
            .store(in: &cancellables)
        model.load()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
