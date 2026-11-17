import UIKit

final class AddressViewController: UIViewController {
    private let scrollView = UIScrollView()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.addSubview(scrollView)
        Task { [self] in
            for await note in NotificationCenter.default.notifications(named: UIResponder.keyboardWillShowNotification) {
                self.adjustInsets(note)
            }
        }
    }

    private func adjustInsets(_ note: Notification) {
        guard let frame = note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect else { return }
        scrollView.contentInset.bottom = frame.height
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
