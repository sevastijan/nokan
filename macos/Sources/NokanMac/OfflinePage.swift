import Foundation

/// Minimal page shown when Nokan cannot be reached; retries on its own every 15 seconds.
/// Styled with the Nokan design-system tokens (Geist falls back to the system font).
enum OfflinePage {
    /// Builds the page.
    ///
    /// - Parameters:
    ///   - reason: Error description shown to the user.
    ///   - retryURL: URL loaded by the retry link and the automatic refresh.
    /// - Returns: HTML source.
    static func html(reason: String, retryURL: URL) -> String {
        typealias Hex = DesignTokens.Hex
        let url = escape(retryURL.absoluteString)
        return """
        <!doctype html>
        <html lang="pl"><head><meta charset="utf-8">
        <meta http-equiv="refresh" content="15;url=\(url)">
        <style>
          :root { color-scheme: dark light; --bg: \(Hex.backgroundAppDark); --fg: \(Hex.foregroundDark);
                  --muted: \(Hex.foregroundMutedDark); --accent: \(Hex.accentDark); }
          @media (prefers-color-scheme: light) {
            :root { --bg: \(Hex.backgroundAppLight); --fg: \(Hex.foregroundLight);
                    --muted: \(Hex.foregroundMutedLight); --accent: \(Hex.accentLight); }
          }
          body { margin: 0; height: 100vh; display: grid; place-items: center; background: var(--bg); color: var(--fg);
                 font: 400 14px/20px Geist, -apple-system, BlinkMacSystemFont, sans-serif; }
          h1 { font-size: 20px; line-height: 28px; font-weight: 600; margin: 0 0 8px; }
          p { color: var(--muted); margin: 0 0 4px; font-size: 13px; line-height: 18px; }
          a { display: inline-flex; margin-top: 16px; height: 32px; align-items: center; padding: 0 12px; border-radius: 6px;
              background: var(--accent); color: \(Hex.accentForeground); font-weight: 500; text-decoration: none; }
        </style></head>
        <body><div style="text-align:center">
          <h1>Brak połączenia z Nokanem</h1>
          <p>\(escape(reason))</p>
          <p>Ponowna próba za 15 s.</p>
          <a href="\(url)">Spróbuj teraz</a>
        </div></body></html>
        """
    }

    private static func escape(_ text: String) -> String {
        text.replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
    }
}
