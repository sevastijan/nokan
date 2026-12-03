import Foundation

/// Decides whether a navigation stays inside the app window or opens in the default browser.
///
/// Rules:
/// - `mailto:`, `tel:` and `sms:` always open externally.
/// - Non-web schemes (`about:`, `blob:`, `data:`) stay inside.
/// - Programmatic navigations (redirects, form posts, OAuth flows) stay inside.
/// - A user click on a Nokan page that leads to another host opens externally.
public enum LinkPolicy {
    /// Result of a navigation check.
    public enum Decision: Equatable {
        /// Load inside the app window.
        case allow
        /// Cancel and hand the URL to the default browser or handler.
        case openExternally
    }

    private static let externalSchemes: Set<String> = ["mailto", "tel", "sms"]
    private static let webSchemes: Set<String> = ["http", "https"]

    /// Decides what to do with a navigation.
    ///
    /// - Parameters:
    ///   - target: URL the web view is about to load.
    ///   - current: URL currently shown in the web view, if any.
    ///   - isUserClick: `true` when the navigation comes from a link the user clicked.
    ///   - appHost: host of the Nokan web app, e.g. `nokan.nkdlab.space`.
    /// - Returns: The decision for this navigation.
    public static func decide(target: URL, current: URL?, isUserClick: Bool, appHost: String) -> Decision {
        let scheme = target.scheme?.lowercased() ?? ""
        if externalSchemes.contains(scheme) { return .openExternally }
        guard webSchemes.contains(scheme) else { return .allow }
        guard isUserClick else { return .allow }

        let onAppPage = current.map { isAppURL($0, appHost: appHost) } ?? true
        if onAppPage && !isAppURL(target, appHost: appHost) { return .openExternally }
        return .allow
    }

    /// Tells whether a URL belongs to the Nokan web app.
    ///
    /// - Parameters:
    ///   - url: URL to check.
    ///   - appHost: host of the Nokan web app.
    /// - Returns: `true` when the host matches, case-insensitively.
    public static func isAppURL(_ url: URL, appHost: String) -> Bool {
        url.host?.lowercased() == appHost.lowercased()
    }
}
