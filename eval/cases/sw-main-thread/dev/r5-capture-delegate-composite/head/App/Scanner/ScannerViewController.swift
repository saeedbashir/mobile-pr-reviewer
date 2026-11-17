import AVFoundation
import UIKit

final class ScannerViewController: UIViewController, AVCaptureVideoDataOutputSampleBufferDelegate {
    @IBOutlet private var exposureLabel: UILabel!
    private let captureSession = AVCaptureSession()
    private let sessionQueue = DispatchQueue(label: "scanner.session")
    private let videoOutput = AVCaptureVideoDataOutput()
    private let videoQueue = DispatchQueue(label: "scanner.video")

    override func viewDidLoad() {
        super.viewDidLoad()
        guard let camera = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: camera) else { return }
        captureSession.addInput(input)
        videoOutput.setSampleBufferDelegate(self, queue: videoQueue)
        captureSession.addOutput(videoOutput)
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        sessionQueue.async { [captureSession] in
            captureSession.startRunning()
        }
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer,
                       from connection: AVCaptureConnection) {
        let luma = ExposureMeter.meanLuma(of: sampleBuffer)
        exposureLabel.text = luma < 0.2 ? ScannerStrings.tooDark : ScannerStrings.ready
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
