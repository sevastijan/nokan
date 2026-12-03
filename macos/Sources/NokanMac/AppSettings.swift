import Carbon.HIToolbox
import Foundation

/// Configuration and persisted preferences of the client.
///
/// Override the server for local development with:
/// `defaults write space.nkdlab.nokan baseURL http://localhost:3000`
enum AppSettings {
    private static let defaults = UserDefaults.standard

    private enum Key {
        static let baseURL = "baseURL"
        static let showInDock = "showInDock"
        static let loginItemConfigured = "loginItemConfigured"
    }

    /// Production URL of the Nokan web app.
    static let productionURL = URL(string: "https://nokan.nkdlab.space")!

    /// URL loaded at start; production unless overridden in user defaults.
    static var baseURL: URL {
        guard let raw = defaults.string(forKey: Key.baseURL),
              let url = URL(string: raw),
              url.scheme == "https" || url.scheme == "http",
              url.host != nil
        else { return productionURL }
        return url
    }

    /// Host of `baseURL`, used to tell app pages from external links.
    static var appHost: String { baseURL.host ?? productionURL.host! }

    /// Safari user agent: Google sign-in refuses embedded web views that do not look like a browser.
    static let userAgent =
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"

    /// Global shortcut that shows or hides the window: Option + Command + N.
    static let hotKeyCode = UInt32(kVK_ANSI_N)
    static let hotKeyModifiers = UInt32(optionKey | cmdKey)
    static let hotKeyLabel = "⌥⌘N"

    /// Whether the app shows a Dock icon in addition to the menu bar icon.
    static var showInDock: Bool {
        get { defaults.object(forKey: Key.showInDock) as? Bool ?? true }
        set { defaults.set(newValue, forKey: Key.showInDock) }
    }

    /// Whether launch at login was already set up once (so a user's "off" choice sticks).
    static var loginItemConfigured: Bool {
        get { defaults.bool(forKey: Key.loginItemConfigured) }
        set { defaults.set(newValue, forKey: Key.loginItemConfigured) }
    }
}
