import UIKit

final class AvatarLoader {
    var image: UIImage?

    func load(_ url: URL) {
        URLSession.shared.dataTask(with: url) { data, _, _ in
            self.image = data.flatMap(UIImage.init(data:))
        }.resume()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
