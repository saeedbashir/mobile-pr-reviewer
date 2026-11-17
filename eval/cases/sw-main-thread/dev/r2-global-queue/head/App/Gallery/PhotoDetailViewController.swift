import UIKit

final class PhotoDetailViewController: UIViewController {
    @IBOutlet private var imageView: UIImageView!
    @IBOutlet private var sizeLabel: UILabel!
    var photo: Photo!

    override func viewDidLoad() {
        super.viewDidLoad()
        renderPreview()
    }

    private func renderPreview() {
        let original = photo.original
        DispatchQueue.global(qos: .userInitiated).async {
            let size = CGSize(width: 1024, height: 1024)
            let preview = UIGraphicsImageRenderer(size: size).image { _ in
                original.draw(in: CGRect(origin: .zero, size: size))
            }
            self.imageView.image = preview
            self.sizeLabel.text = "1024 x 1024"
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
