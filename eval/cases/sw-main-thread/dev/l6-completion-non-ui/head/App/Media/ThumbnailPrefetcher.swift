import UIKit

final class ThumbnailPrefetcher {
    private let cache = NSCache<NSURL, UIImage>()

    func prefetch(_ urls: [URL]) {
        for url in urls where cache.object(forKey: url as NSURL) == nil {
            URLSession.shared.dataTask(with: url) { [cache] data, _, _ in
                guard let data, let image = UIImage(data: data) else { return }
                cache.setObject(image, forKey: url as NSURL)
            }.resume()
        }
    }

    func cachedImage(for url: URL) -> UIImage? {
        cache.object(forKey: url as NSURL)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
