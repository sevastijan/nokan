import WebKit

/// Breaks the retain cycle between `WKUserContentController` (which retains its handlers)
/// and the object that owns the web view.
final class ScriptMessageProxy: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?

    /// - Parameter target: The real handler, held weakly.
    init(target: WKScriptMessageHandler) {
        self.target = target
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(controller, didReceive: message)
    }
}
