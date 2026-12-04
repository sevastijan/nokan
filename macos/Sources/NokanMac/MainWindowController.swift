import AppKit
import NokanCore
import WebKit

/// Receives what the web page reports through the JavaScript bridge.
protocol MainWindowControllerDelegate: AnyObject {
    /// The page sent a bridge message (notification, badge, permission request).
    func mainWindow(_ controller: MainWindowController, didReceive message: BridgeMessage)
    /// The window became key, i.e. the user is looking at Nokan.
    func mainWindowDidBecomeKey(_ controller: MainWindowController)
}

/// The single app window hosting the Nokan web app in a `WKWebView`.
///
/// Closing the window only hides it, so the page keeps running and keeps delivering
/// notifications; the app quits with Command-Q or from the menu bar.
final class MainWindowController: NSWindowController, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private static let frameName = "NokanMainWindow"
    private static let zoomStep: CGFloat = 0.1
    private static let zoomRange: ClosedRange<CGFloat> = 0.5...2.0

    weak var delegate: MainWindowControllerDelegate?

    private let webView: WKWebView
    private let downloads = DownloadHandler()
    private var permission: NotificationPermission
    private var titleObservation: NSKeyValueObservation?

    /// Creates the window and the web view; call `loadHome()` to start.
    ///
    /// - Parameter permission: Notification permission known at launch.
    init(permission: NotificationPermission) {
        self.permission = permission

        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = true
        configuration.preferences.isElementFullscreenEnabled = true
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.customUserAgent = AppSettings.userAgent
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsMagnification = true
        if #available(macOS 13.3, *) { webView.isInspectable = true }
        // Design-system background instead of a white flash while a page loads.
        webView.underPageBackgroundColor = DesignTokens.backgroundApp
        self.webView = webView

        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Nokan"
        window.minSize = NSSize(width: 800, height: 500)
        window.tabbingMode = .disallowed
        window.isReleasedWhenClosed = false
        window.backgroundColor = DesignTokens.backgroundApp
        window.contentView = webView
        if !window.setFrameUsingName(Self.frameName) { window.center() }
        window.setFrameAutosaveName(Self.frameName)

        super.init(window: window)

        window.delegate = self
        webView.navigationDelegate = self
        webView.uiDelegate = self
        configuration.userContentController.add(ScriptMessageProxy(target: self), name: BridgeScript.handlerName)
        installBridgeScript()
        titleObservation = webView.observe(\.title, options: [.new]) { [weak window] webView, _ in
            let title = webView.title ?? ""
            window?.title = title.isEmpty ? "Nokan" : title
        }
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported")
    }

    // MARK: Public API

    /// Loads the Nokan start page.
    func loadHome() {
        webView.load(URLRequest(url: AppSettings.baseURL))
    }

    /// Opens a page of the Nokan web app, unless it is already the one on screen.
    ///
    /// - Parameter url: Page on the app host.
    func open(_ url: URL) {
        guard LinkPolicy.isAppURL(url, appHost: AppSettings.appHost), url != webView.url else { return }
        webView.load(URLRequest(url: url))
    }

    /// Reloads the current page, or the start page when nothing is loaded.
    func reload() {
        if webView.url == nil || webView.url?.scheme == "about" { loadHome() } else { webView.reload() }
    }

    /// Brings the window to the front and activates the app.
    func show() {
        NSApp.activate(ignoringOtherApps: true)
        showWindow(nil)
        window?.makeKeyAndOrderFront(nil)
    }

    /// Shows the window, or hides the app when the window is already in front.
    func toggle() {
        if NSApp.isActive, window?.isKeyWindow == true {
            NSApp.hide(nil)
        } else {
            show()
        }
    }

    /// Tells the page about a new notification permission and keeps it for future page loads.
    ///
    /// - Parameter permission: Current native permission.
    func updatePermission(_ permission: NotificationPermission) {
        self.permission = permission
        installBridgeScript()
        webView.evaluateJavaScript(BridgeScript.setPermissionCall(permission), completionHandler: nil)
    }

    /// Handles a click on a notification: shows the window and fires the page's `onclick`.
    /// If the page was reloaded meanwhile, opens the page that created the notification.
    ///
    /// - Parameters:
    ///   - id: Shim id of the notification.
    ///   - url: Page that created the notification.
    func handleNotificationClick(id: String, url: URL?) {
        show()
        webView.evaluateJavaScript(BridgeScript.clickCall(id: id)) { [weak self] result, _ in
            guard let self, (result as? Bool) != true,
                  let url, LinkPolicy.isAppURL(url, appHost: AppSettings.appHost),
                  url != self.webView.url
            else { return }
            self.webView.load(URLRequest(url: url))
        }
    }

    // MARK: Menu actions (reached through the responder chain)

    @objc func zoomInPage(_ sender: Any?) { setPageZoom(webView.pageZoom + Self.zoomStep) }
    @objc func zoomOutPage(_ sender: Any?) { setPageZoom(webView.pageZoom - Self.zoomStep) }
    @objc func resetPageZoom(_ sender: Any?) { setPageZoom(1.0) }
    @objc func reloadPage(_ sender: Any?) { reload() }

    private func setPageZoom(_ value: CGFloat) {
        webView.pageZoom = min(max(value, Self.zoomRange.lowerBound), Self.zoomRange.upperBound)
    }

    // MARK: Bridge

    private func installBridgeScript() {
        let controller = webView.configuration.userContentController
        controller.removeAllUserScripts()
        controller.addUserScript(WKUserScript(
            source: BridgeScript.source(permission: permission),
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        // Only Nokan pages may talk to the app, never a sign-in provider or an embedded frame.
        guard message.frameInfo.isMainFrame,
              message.frameInfo.securityOrigin.host.lowercased() == AppSettings.appHost.lowercased(),
              let bridgeMessage = BridgeMessage(body: message.body)
        else { return }
        delegate?.mainWindow(self, didReceive: bridgeMessage)
    }

    // MARK: NSWindowDelegate

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        sender.orderOut(nil)
        return false
    }

    func windowDidBecomeKey(_ notification: Notification) {
        delegate?.mainWindowDidBecomeKey(self)
    }

    // MARK: WKNavigationDelegate

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else { return decisionHandler(.allow) }
        if navigationAction.shouldPerformDownload { return decisionHandler(.download) }
        if let frame = navigationAction.targetFrame, !frame.isMainFrame { return decisionHandler(.allow) }

        let decision = LinkPolicy.decide(
            target: url,
            current: webView.url,
            isUserClick: navigationAction.navigationType == .linkActivated,
            appHost: AppSettings.appHost
        )
        switch decision {
        case .openExternally:
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
        case .allow:
            decisionHandler(.allow)
        }
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        let disposition = (navigationResponse.response as? HTTPURLResponse)?
            .value(forHTTPHeaderField: "Content-Disposition")?
            .lowercased() ?? ""
        let isAttachment = disposition.hasPrefix("attachment")
        decisionHandler(navigationResponse.canShowMIMEType && !isAttachment ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        downloads.adopt(download)
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        downloads.adopt(download)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let nsError = error as NSError
        let ignored = (nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled)
            || (nsError.domain == "WebKitErrorDomain" && nsError.code == 102) // interrupted by a download or policy
        guard !ignored else { return }
        webView.loadHTMLString(OfflinePage.html(reason: nsError.localizedDescription, retryURL: AppSettings.baseURL), baseURL: nil)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        reload()
    }

    // MARK: WKUIDelegate

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        // target="_blank" and window.open: external sites go to the browser, the rest stays here.
        if let url = navigationAction.request.url,
           ["http", "https"].contains(url.scheme?.lowercased() ?? ""),
           !LinkPolicy.isAppURL(url, appHost: AppSettings.appHost) {
            NSWorkspace.shared.open(url)
        } else {
            webView.load(navigationAction.request)
        }
        return nil
    }

    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        guard let window else {
            completionHandler(panel.runModal() == .OK ? panel.urls : nil)
            return
        }
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        let alert = makeAlert(message, buttons: ["OK"])
        present(alert) { _ in completionHandler() }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        let alert = makeAlert(message, buttons: ["OK", "Anuluj"])
        present(alert) { completionHandler($0 == .alertFirstButtonReturn) }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptTextInputPanelWithPrompt prompt: String,
        defaultText: String?,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (String?) -> Void
    ) {
        let alert = makeAlert(prompt, buttons: ["OK", "Anuluj"])
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 24))
        field.stringValue = defaultText ?? ""
        alert.accessoryView = field
        alert.window.initialFirstResponder = field
        present(alert) { completionHandler($0 == .alertFirstButtonReturn ? field.stringValue : nil) }
    }

    private func makeAlert(_ message: String, buttons: [String]) -> NSAlert {
        let alert = NSAlert()
        alert.messageText = message
        buttons.forEach { alert.addButton(withTitle: $0) }
        return alert
    }

    private func present(_ alert: NSAlert, completion: @escaping (NSApplication.ModalResponse) -> Void) {
        if let window, window.isVisible {
            alert.beginSheetModal(for: window, completionHandler: completion)
        } else {
            completion(alert.runModal())
        }
    }
}
