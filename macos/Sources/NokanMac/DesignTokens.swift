import AppKit

/// Colors of the Nokan design system (`src/app/styles/globals.css`, source of truth `tokens.json`)
/// used by the few native surfaces, so the window matches the web app in dark and light mode.
enum DesignTokens {
    /// `--bg-app`: window and page background.
    static let backgroundApp = dynamic(dark: 0x0A0C0F, light: 0xF6F7F9)

    /// Hex values for the offline HTML page, which follows `prefers-color-scheme` itself.
    enum Hex {
        static let backgroundAppDark = "#0a0c0f"
        static let backgroundAppLight = "#f6f7f9"
        static let foregroundDark = "#edeff2"
        static let foregroundLight = "#0e1116"
        static let foregroundMutedDark = "#a1a8b3"
        static let foregroundMutedLight = "#4a525d"
        static let accentDark = "#00d38d"
        static let accentLight = "#00c281"
        static let accentForeground = "#03140d"
    }

    /// Builds a color that follows the system appearance.
    ///
    /// - Parameters:
    ///   - dark: RGB hex used in dark mode.
    ///   - light: RGB hex used in light mode.
    /// - Returns: A dynamic `NSColor`.
    private static func dynamic(dark: UInt32, light: UInt32) -> NSColor {
        NSColor(name: nil) { appearance in
            let isDark = appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
            return rgb(isDark ? dark : light)
        }
    }

    private static func rgb(_ hex: UInt32) -> NSColor {
        NSColor(
            srgbRed: CGFloat((hex >> 16) & 0xFF) / 255,
            green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: 1
        )
    }
}
