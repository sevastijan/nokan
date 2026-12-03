import Foundation

/// Builds safe, non-colliding file names for downloads.
public enum DownloadNaming {
    /// Fallback name when the server suggests none.
    public static let fallbackName = "download"

    /// Removes path separators and control characters from a suggested file name.
    ///
    /// - Parameter suggested: File name proposed by the server.
    /// - Returns: A name that cannot escape the target directory.
    public static func sanitize(_ suggested: String) -> String {
        let forbidden = CharacterSet(charactersIn: "/:\\").union(.controlCharacters)
        let cleaned = suggested
            .components(separatedBy: forbidden)
            .joined(separator: "-")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let withoutLeadingDots = String(cleaned.drop(while: { $0 == "." }))
        return withoutLeadingDots.isEmpty ? fallbackName : withoutLeadingDots
    }

    /// Returns a URL in `directory` that does not exist yet, adding " (n)" before the extension.
    ///
    /// - Parameters:
    ///   - directory: Target directory, e.g. `~/Downloads`.
    ///   - suggested: File name proposed by the server.
    ///   - exists: Predicate telling whether a file already exists (injected for tests).
    /// - Returns: A free file URL.
    public static func uniqueURL(in directory: URL, suggested: String, exists: (URL) -> Bool) -> URL {
        let name = sanitize(suggested)
        let candidate = directory.appendingPathComponent(name)
        guard exists(candidate) else { return candidate }

        let base = (name as NSString).deletingPathExtension
        let ext = (name as NSString).pathExtension
        var index = 1
        while true {
            let numbered = ext.isEmpty ? "\(base) (\(index))" : "\(base) (\(index)).\(ext)"
            let url = directory.appendingPathComponent(numbered)
            if !exists(url) { return url }
            index += 1
        }
    }
}
