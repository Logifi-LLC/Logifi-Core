import Foundation
import Capacitor
import WebKit
import UIKit

@objc(SkyWestSkedPlusPlugin)
public class SkyWestSkedPlusPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SkyWestSkedPlusPlugin"
    public let jsName = "SkyWestSkedPlus"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "openLogin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSkedPlusExport", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hasSessionCookies", returnType: CAPPluginReturnPromise),
    ]

    private static let cookieHost = "skywestonline.com"
    private var pendingCall: CAPPluginCall?
    private var sessionWebView: WKWebView?
    private var sessionContainer: UIViewController?
    private var captureCsv = false
    private var activeDownload: WKDownload?
    private var downloadFileURL: URL?

    @objc func openLogin(_ call: CAPPluginCall) {
        let urlString = call.getString("url") ?? "https://www.skywestonline.com/OO/Account/Login"
        guard let url = URL(string: urlString) else {
            call.reject("Invalid login URL")
            return
        }
        DispatchQueue.main.async { [weak self] in
            self?.presentSessionWeb(url: url, call: call, captureCsv: false)
        }
    }

    @objc func openSkedPlusExport(_ call: CAPPluginCall) {
        let urlString = call.getString("url") ?? "https://www.skywestonline.com/OO/SkedPlusPlus/"
        guard let url = URL(string: urlString) else {
            call.reject("Invalid SkedPlus URL")
            return
        }
        DispatchQueue.main.async { [weak self] in
            self?.presentSessionWeb(url: url, call: call, captureCsv: true)
        }
    }

    @objc func clearSession(_ call: CAPPluginCall) {
        let store = WKWebsiteDataStore.default()
        let types = WKWebsiteDataStore.allWebsiteDataTypes()
        store.fetchDataRecords(ofTypes: types) { records in
            let filtered = records.filter { $0.displayName.contains(Self.cookieHost) }
            store.removeData(ofTypes: types, for: filtered) {
                call.resolve(["cleared": true])
            }
        }
    }

    @objc func hasSessionCookies(_ call: CAPPluginCall) {
        WKWebsiteDataStore.default().httpCookieStore.getAllCookies { cookies in
            let has = cookies.contains { $0.domain.contains(Self.cookieHost) && !$0.value.isEmpty }
            call.resolve(["hasCookies": has])
        }
    }

    private func bridgePresenter() -> UIViewController? {
        bridge?.viewController
    }

    private func makeWebView() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        return web
    }

    private func presentSessionWeb(url: URL, call: CAPPluginCall, captureCsv: Bool) {
        guard let presenter = bridgePresenter() else {
            call.reject("No view controller")
            return
        }
        if pendingCall != nil {
            call.reject("SkyWest session already open")
            return
        }
        pendingCall = call
        self.captureCsv = captureCsv
        let web = makeWebView()
        sessionWebView = web

        let vc = UIViewController()
        vc.view.backgroundColor = .systemBackground
        web.translatesAutoresizingMaskIntoConstraints = false
        vc.view.addSubview(web)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: vc.view.safeAreaLayoutGuide.topAnchor),
            web.leadingAnchor.constraint(equalTo: vc.view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: vc.view.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: vc.view.bottomAnchor, constant: -52),
        ])

        let toolbar = UIToolbar()
        toolbar.translatesAutoresizingMaskIntoConstraints = false
        vc.view.addSubview(toolbar)
        NSLayoutConstraint.activate([
            toolbar.leadingAnchor.constraint(equalTo: vc.view.leadingAnchor),
            toolbar.trailingAnchor.constraint(equalTo: vc.view.trailingAnchor),
            toolbar.bottomAnchor.constraint(equalTo: vc.view.safeAreaLayoutGuide.bottomAnchor),
            toolbar.heightAnchor.constraint(equalToConstant: 44),
        ])
        let done = UIBarButtonItem(
            title: "Done",
            style: .done,
            target: self,
            action: #selector(onSessionDone)
        )
        let cancel = UIBarButtonItem(
            title: "Cancel",
            style: .plain,
            target: self,
            action: #selector(onSessionCancel)
        )
        toolbar.setItems([cancel, UIBarButtonItem.flexibleSpace(), done], animated: false)

        let nav = UINavigationController(rootViewController: vc)
        nav.modalPresentationStyle = .pageSheet
        nav.presentationController?.delegate = self
        sessionContainer = nav
        presenter.present(nav, animated: true) {
            web.load(URLRequest(url: url))
        }
    }

    @objc private func onSessionDone() {
        guard let call = pendingCall else { return }
        pendingCall = nil
        dismissSession { call.resolve(["presented": true]) }
    }

    @objc private func onSessionCancel() {
        resolveCancelledAndDismiss()
    }

    private func resolveCancelledAndDismiss() {
        guard let call = pendingCall else { return }
        pendingCall = nil
        dismissSession { call.resolve(["cancelled": true, "csv": ""]) }
    }

    private func dismissSession(completion: @escaping () -> Void) {
        sessionContainer?.dismiss(animated: true) { [weak self] in
            self?.clearSessionState()
            completion()
        }
    }

    private func clearSessionState() {
        sessionWebView = nil
        sessionContainer = nil
        activeDownload = nil
        if let url = downloadFileURL {
            try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
        }
        downloadFileURL = nil
        captureCsv = false
    }

    private func finishWithCsv(_ csv: String) {
        guard let call = pendingCall else { return }
        pendingCall = nil
        dismissSession { call.resolve(["csv": csv]) }
    }

    private func failDownload(_ message: String) {
        guard let call = pendingCall else { return }
        pendingCall = nil
        dismissSession { call.reject(message) }
    }
}

extension SkyWestSkedPlusPlugin: UIAdaptivePresentationControllerDelegate {
    public func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        let call = pendingCall
        pendingCall = nil
        clearSessionState()
        call?.resolve(["cancelled": true, "csv": ""])
    }
}

extension SkyWestSkedPlusPlugin: WKNavigationDelegate {
    public func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        if captureCsv && navigationAction.shouldPerformDownload {
            decisionHandler(.download)
            return
        }
        decisionHandler(.allow)
    }

    public func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        if shouldDownloadCsv(navigationResponse) {
            decisionHandler(.download)
            return
        }
        decisionHandler(.allow)
    }

    public func webView(
        _ webView: WKWebView,
        navigationAction: WKNavigationAction,
        didBecome download: WKDownload
    ) {
        attachDownload(download)
    }

    public func webView(
        _ webView: WKWebView,
        navigationResponse: WKNavigationResponse,
        didBecome download: WKDownload
    ) {
        attachDownload(download)
    }

    private func attachDownload(_ download: WKDownload) {
        activeDownload = download
        download.delegate = self
    }

    private func shouldDownloadCsv(_ navigationResponse: WKNavigationResponse) -> Bool {
        guard captureCsv else { return false }
        if !navigationResponse.canShowMIMEType { return true }

        let mime = (navigationResponse.response.mimeType ?? "").lowercased()
        if mime.contains("csv") || mime.contains("text/plain") { return true }

        let url = navigationResponse.response.url?.absoluteString.lowercased() ?? ""
        if url.contains(".csv") { return true }

        guard let http = navigationResponse.response as? HTTPURLResponse else { return false }
        let disposition = (http.value(forHTTPHeaderField: "Content-Disposition") ?? "").lowercased()
        return disposition.contains("attachment") || disposition.contains(".csv")
    }
}

extension SkyWestSkedPlusPlugin: WKDownloadDelegate {
    public func download(
        _ download: WKDownload,
        decideDestinationUsing response: URLResponse,
        suggestedFilename: String,
        completionHandler: @escaping (URL?) -> Void
    ) {
        let name = suggestedFilename.isEmpty ? "skedplus.csv" : suggestedFilename
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(
            UUID().uuidString,
            isDirectory: true
        )
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        } catch {
            completionHandler(nil)
            return
        }
        let dest = dir.appendingPathComponent(name)
        downloadFileURL = dest
        completionHandler(dest)
    }

    public func downloadDidFinish(_ download: WKDownload) {
        DispatchQueue.main.async { [weak self] in
            self?.completeCsvDownload()
        }
    }

    public func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        DispatchQueue.main.async { [weak self] in
            self?.failDownload("Could not download SkedPlus+ CSV")
        }
    }

    private func completeCsvDownload() {
        guard let url = downloadFileURL else {
            failDownload("Could not download SkedPlus+ CSV")
            return
        }
        let data = try? Data(contentsOf: url)
        let csv = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
        downloadFileURL = nil
        finishWithCsv(csv)
    }
}
