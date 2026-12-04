import Foundation

/// Turns a `nokan://` link into the page of the Nokan web app it points to.
///
/// Format: `nokan://open/<path>?<query>#<fragment>`, e.g. `nokan://open/board/1?task=NG-12`.
/// The web app sends such links from its hand-off page when the user wants links from
/// Slack, e-mail and other apps to open here instead of in the browser.
public enum DeepLink {
    /// URL scheme registered by the app in `Info.plist`.
    public static let scheme = "nokan"

    private static let openHost = "open"

    /// Resolves a deep link against the web app's address.
    ///
    /// Only the path, query and fragment are taken from the link; scheme, host and port
    /// always come from `baseURL`, so a link can never load another site in the window.
    ///
    /// - Parameters:
    ///   - url: Link the system handed to the app.
    ///   - baseURL: Address of the Nokan web app.
    /// - Returns: Page to load, or `nil` when the link is not a valid `nokan://open` link.
    public static func resolve(_ url: URL, baseURL: URL) -> URL? {
        guard url.scheme?.lowercased() == scheme, url.host?.lowercased() == openHost,
              let link = URLComponents(url: url, resolvingAgainstBaseURL: false),
              var target = URLComponents(url: baseURL, resolvingAgainstBaseURL: false)
        else { return nil }

        let path = link.percentEncodedPath
        guard path.isEmpty || (path.hasPrefix("/") && !path.hasPrefix("//")) else { return nil }

        target.percentEncodedPath = path.isEmpty ? "/" : path
        target.percentEncodedQuery = link.percentEncodedQuery
        target.percentEncodedFragment = link.percentEncodedFragment
        return target.url
    }
}
