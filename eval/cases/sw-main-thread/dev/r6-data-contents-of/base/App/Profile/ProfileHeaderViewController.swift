import UIKit

final class ProfileHeaderViewController: UIViewController {
    @IBOutlet private var avatarView: UIImageView!
    @IBOutlet private var nameLabel: UILabel!
    var user: User!

    override func viewDidLoad() {
        super.viewDidLoad()
        nameLabel.text = user.displayName
        avatarView.image = UIImage(systemName: "person.circle")
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
