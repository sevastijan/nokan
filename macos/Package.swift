// swift-tools-version:5.9
import PackageDescription

/// Nokan macOS client: a native shell around the Nokan web app with menu bar,
/// native notifications, a global shortcut and launch at login.
let package = Package(
    name: "NokanMac",
    platforms: [.macOS(.v13)],
    products: [
        .executable(name: "Nokan", targets: ["NokanMac"]),
    ],
    targets: [
        // Pure Foundation logic, unit tested on the host.
        .target(name: "NokanCore"),
        // AppKit / WebKit shell.
        .executableTarget(name: "NokanMac", dependencies: ["NokanCore"]),
        .testTarget(name: "NokanCoreTests", dependencies: ["NokanCore"]),
    ]
)
