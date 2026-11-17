import UIKit

final class FilterPreviewViewController: UIViewController {
    @IBOutlet private var imageView: UIImageView!
    var source: UIImage!
    private let filter = SepiaFilter()

    override func viewDidLoad() {
        super.viewDidLoad()
        imageView.image = source
        let input: UIImage = source
        Task.detached(priority: .userInitiated) { [filter, weak self] in
            let output = filter.apply(to: input)
            await MainActor.run {
                self?.imageView.image = output
            }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
