import UIKit

final class PhotoDetailViewController: UIViewController {
    @IBOutlet private var imageView: UIImageView!
    @IBOutlet private var sizeLabel: UILabel!
    var photo: Photo!

    override func viewDidLoad() {
        super.viewDidLoad()
        imageView.image = photo.original
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
