import UIKit

final class AppearanceViewController: UIViewController {
    @IBOutlet private var previewLabel: UILabel!
    private let settings = AppearanceSettings.shared

    override func viewDidLoad() {
        super.viewDidLoad()
        applyTheme()
    }

    @IBAction private func themeChanged(_ sender: UISegmentedControl) {
        settings.theme = Theme(rawValue: sender.selectedSegmentIndex) ?? .system
        applyTheme()
    }

    private func applyTheme() {
        DispatchQueue.main.sync {
            view.backgroundColor = settings.theme.background
            previewLabel.textColor = settings.theme.foreground
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
