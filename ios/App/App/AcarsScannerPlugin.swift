import Foundation
import Capacitor
import UIKit
import Vision
import PhotosUI
import AVFoundation

@objc(AcarsScannerPlugin)
public class AcarsScannerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AcarsScannerPlugin"
    public let jsName = "AcarsScanner"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "scanAcars", returnType: CAPPluginReturnPromise)
    ]

    private var pendingCall: CAPPluginCall?
    private var imagePicker: UIImagePickerController?

    @objc func scanAcars(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            if self.pendingCall != nil {
                call.reject("Scan already in progress")
                return
            }
            self.pendingCall = call
            let source = call.getString("source") ?? "prompt"
            switch source {
            case "camera":
                self.presentCamera()
            case "photos":
                self.presentPhotoLibrary()
            default:
                self.presentSourcePrompt()
            }
        }
    }

    private func bridgeViewController() -> UIViewController? {
        bridge?.viewController
    }

    private func finishCancelled() {
        guard let call = pendingCall else { return }
        pendingCall = nil
        call.resolve([
            "lines": [] as [[String: Any]],
            "fullText": "",
            "cancelled": true
        ])
    }

    private func finishWithImage(_ image: UIImage) {
        guard let call = pendingCall else { return }
        pendingCall = nil
        recognizeText(in: image) { result in
            switch result {
            case .success(let payload):
                call.resolve(payload)
            case .failure(let error):
                call.reject("Vision failed", nil, error)
            }
        }
    }

    private func presentSourcePrompt() {
        guard let presenter = bridgeViewController() else {
            pendingCall?.reject("No view controller")
            pendingCall = nil
            return
        }
        let sheet = UIAlertController(title: nil, message: nil, preferredStyle: .actionSheet)
        if UIImagePickerController.isSourceTypeAvailable(.camera) {
            sheet.addAction(UIAlertAction(title: "Take Photo", style: .default) { [weak self] _ in
                self?.presentCamera()
            })
        }
        sheet.addAction(UIAlertAction(title: "Choose from Photo Library", style: .default) { [weak self] _ in
            self?.presentPhotoLibrary()
        })
        sheet.addAction(UIAlertAction(title: "Cancel", style: .cancel) { [weak self] _ in
            self?.finishCancelled()
        })
        if let pop = sheet.popoverPresentationController {
            pop.sourceView = presenter.view
            pop.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 0, height: 0)
        }
        presenter.present(sheet, animated: true)
    }

    private func presentCamera() {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            pendingCall?.reject("Camera is not available on this device")
            pendingCall = nil
            return
        }
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.delegate = self
        picker.allowsEditing = false
        imagePicker = picker
        bridgeViewController()?.present(picker, animated: true)
    }

    private func presentPhotoLibrary() {
        if #available(iOS 14.0, *) {
            var config = PHPickerConfiguration(photoLibrary: .shared())
            config.filter = .images
            config.selectionLimit = 1
            let picker = PHPickerViewController(configuration: config)
            picker.delegate = self
            bridgeViewController()?.present(picker, animated: true)
        } else {
            let picker = UIImagePickerController()
            picker.sourceType = .photoLibrary
            picker.delegate = self
            picker.allowsEditing = false
            imagePicker = picker
            bridgeViewController()?.present(picker, animated: true)
        }
    }

    private func cgOrientation(for image: UIImage) -> CGImagePropertyOrientation {
        switch image.imageOrientation {
        case .up: return .up
        case .down: return .down
        case .left: return .left
        case .right: return .right
        case .upMirrored: return .upMirrored
        case .downMirrored: return .downMirrored
        case .leftMirrored: return .leftMirrored
        case .rightMirrored: return .rightMirrored
        @unknown default: return .up
        }
    }

    private func recognizeText(in image: UIImage, completion: @escaping (Result<[String: Any], Error>) -> Void) {
        guard let cgImage = image.cgImage else {
            completion(.failure(NSError(domain: "AcarsScanner", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid image"])))
            return
        }
        let request = VNRecognizeTextRequest { request, error in
            if let error = error {
                completion(.failure(error))
                return
            }
            let observations = request.results as? [VNRecognizedTextObservation] ?? []
            var lines: [[String: Any]] = []
            var fullParts: [String] = []
            for obs in observations {
                guard let candidate = obs.topCandidates(1).first else { continue }
                let text = candidate.string.trimmingCharacters(in: .whitespacesAndNewlines)
                if text.isEmpty { continue }
                let box = obs.boundingBox
                lines.append([
                    "text": text,
                    "confidence": candidate.confidence,
                    "box": [
                        "x": box.origin.x,
                        "y": box.origin.y,
                        "width": box.size.width,
                        "height": box.size.height
                    ]
                ])
                fullParts.append(text)
            }
            completion(.success([
                "lines": lines,
                "fullText": fullParts.joined(separator: "\n")
            ]))
        }
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false

        let handler = VNImageRequestHandler(cgImage: cgImage, orientation: cgOrientation(for: image), options: [:])
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                try handler.perform([request])
            } catch {
                completion(.failure(error))
            }
        }
    }
}

extension AcarsScannerPlugin: UIImagePickerControllerDelegate, UINavigationControllerDelegate {
    public func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        picker.dismiss(animated: true) { [weak self] in
            self?.imagePicker = nil
            self?.finishCancelled()
        }
    }

    public func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
        let image = (info[.originalImage] as? UIImage)
        picker.dismiss(animated: true) { [weak self] in
            self?.imagePicker = nil
            guard let image = image else {
                self?.pendingCall?.reject("No image selected")
                self?.pendingCall = nil
                return
            }
            self?.finishWithImage(image)
        }
    }
}

@available(iOS 14.0, *)
extension AcarsScannerPlugin: PHPickerViewControllerDelegate {
    public func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let provider = results.first?.itemProvider, provider.canLoadObject(ofClass: UIImage.self) else {
            finishCancelled()
            return
        }
        provider.loadObject(ofClass: UIImage.self) { [weak self] object, error in
            DispatchQueue.main.async {
                if let image = object as? UIImage {
                    self?.finishWithImage(image)
                } else {
                    self?.pendingCall?.reject("Could not load photo", nil, error)
                    self?.pendingCall = nil
                }
            }
        }
    }
}