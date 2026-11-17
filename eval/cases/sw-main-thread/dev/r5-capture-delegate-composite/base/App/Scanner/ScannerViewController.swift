import AVFoundation
import UIKit

final class ScannerViewController: UIViewController {
    @IBOutlet private var exposureLabel: UILabel!
    private let captureSession = AVCaptureSession()
    private let sessionQueue = DispatchQueue(label: "scanner.session")

    override func viewDidLoad() {
        super.viewDidLoad()
        guard let camera = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: camera) else { return }
        captureSession.addInput(input)
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        sessionQueue.async { [captureSession] in
            captureSession.startRunning()
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
