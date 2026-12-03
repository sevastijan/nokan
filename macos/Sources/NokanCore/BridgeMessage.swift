import Foundation

/// A message sent by the injected JavaScript bridge through `window.webkit.messageHandlers.nokan`.
public enum BridgeMessage: Equatable {
    /// The page created a `Notification`.
    case notify(id: String, title: String, body: String, tag: String, url: URL?)
    /// The page called `Notification.close()`.
    case closeNotification(id: String, tag: String)
    /// The page called `Notification.requestPermission()`.
    case requestPermission
    /// The page called `navigator.setAppBadge` / `clearAppBadge`; `nil` means "show a dot".
    case badge(count: Int?)

    /// Maximum accepted length of notification text, to keep a misbehaving page in check.
    public static let maxTextLength = 500

    /// Parses the raw body delivered by `WKScriptMessage`.
    ///
    /// - Parameter body: The `WKScriptMessage.body` value.
    /// - Returns: A message, or `nil` when the body is malformed.
    public init?(body: Any) {
        guard let dict = body as? [String: Any], let type = dict["type"] as? String else { return nil }
        let text: (String) -> String = { key in
            String((dict[key] as? String ?? "").prefix(BridgeMessage.maxTextLength))
        }

        switch type {
        case "notify":
            let id = text("id")
            guard !id.isEmpty else { return nil }
            let url = (dict["url"] as? String).flatMap(URL.init(string:))
            self = .notify(id: id, title: text("title"), body: text("body"), tag: text("tag"), url: url)
        case "closeNotification":
            self = .closeNotification(id: text("id"), tag: text("tag"))
        case "requestPermission":
            self = .requestPermission
        case "badge":
            if let number = dict["count"] as? NSNumber {
                let value = number.intValue
                self = .badge(count: value < 0 ? nil : value)
            } else {
                self = .badge(count: nil)
            }
        default:
            return nil
        }
    }
}
