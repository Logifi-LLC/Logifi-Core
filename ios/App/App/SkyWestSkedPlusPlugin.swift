import Foundation
import Capacitor
import WebKit
import ObjectiveC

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
        let web = makeWebView()
        sessionWebView = web
        objc_setAssociatedObject(web, &AssociatedKeys.captureCsv, captureCsv, .OBJC_ASSOCIATION_RETAIN)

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
        guard let call = pendingCall else { return }
        pendingCall = nil
        dismissSession { call.resolve(["cancelled": true, "csv": ""]) }
    }

    private func dismissSession(completion: @escaping () -> Void) {
        sessionContainer?.dismiss(animated: true) { [weak self] in
            self?.sessionWebView = nil
            self?.sessionContainer = nil
            completion()
        }
    }

    private func finishWithCsv(_ csv: String) {
        guard let call = pendingCall else { return }
        pendingCall = nil
        dismissSession { call.resolve(["csv": csv]) }
    }
}

private enum AssociatedKeys {
    static var captureCsv = "captureCsv"
}

extension SkyWestSkedPlusPlugin: WKNavigationDelegate {
    public func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        let capture = (objc_getAssociatedObject(webView, &AssociatedKeys.captureCsv) as? Bool) ?? false
        guard capture, let http = navigationResponse.response as? HTTPURLResponse else {
            decisionHandler(.allow)
            return
        }
        let mime = (http.mimeType ?? "").lowercased()
        let url = navigationResponse.response.url?.absoluteString.lowercased() ?? ""
        if mime.contains("csv") || mime.contains("text/plain") || url.contains(".csv") {
            decisionHandler(.cancel)
            URLSession.shared.dataTask(with: navigationResponse.response.url!) { [weak self] data, _, _ in
                guard let self = self, let data = data, let text = String(data: data, encoding: .utf8) else {
                    DispatchQueue.main.async { decisionHandler(.allow) }
                    return
                }
                DispatchQueue.main.async {
                    self.finishWithCsv(text)
                }
            }.resume()
            return
        }
        decisionHandler(.allow)
    }
}