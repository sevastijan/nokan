import Foundation

/// Minimal page shown when Nokan cannot be reached; retries on its own every 15 seconds.
enum OfflinePage {
    /// Builds the page.
    ///
    /// - Parameters:
    ///   - reason: Error description shown to the user.
    ///   - retryURL: URL loaded by the retry link and the automatic refresh.
    /// - Returns: HTML source.
    static func html(reason: String, retryURL: URL) -> String {
        let url = escape(retryURL.absoluteString)
        return """
        <!doctype html>
        <html lang="pl"><head><meta charset="utf-8">
        <meta http-equiv="refresh" content="15;url=\(url)">
        <style>
          :root { color-scheme: light dark; }
          body { font: 15px -apple-system, sans-serif; display: grid; place-items: center; height: 100vh; margin: 0;
                 background: #0E172B; color: #E2E8F0; }
          a { color: #fff; background: #2563EB; padding: 8px 16px; border-radius: 999px; text-decoration: none; }
          p { opacity: .7; }
        </style></head>
        <body><div style="text-align:center">
          <h2>Brak połączenia z Nokanem</h2>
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
