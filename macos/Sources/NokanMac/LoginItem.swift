import ServiceManagement

/// Launch at login through `SMAppService` (macOS 13+).
enum LoginItem {
    /// `true` when the app is registered to start at login.
    static var isEnabled: Bool { SMAppService.mainApp.status == .enabled }

    /// `true` when macOS waits for the user to allow the item in System Settings.
    static var requiresApproval: Bool { SMAppService.mainApp.status == .requiresApproval }

    /// Registers or unregisters the app as a login item.
    ///
    /// - Parameter enabled: Desired state.
    /// - Throws: The `SMAppService` error when macOS refuses the change.
    static func setEnabled(_ enabled: Bool) throws {
        if enabled {
            try SMAppService.mainApp.register()
        } else {
            try SMAppService.mainApp.unregister()
        }
    }

    /// Opens System Settings > General > Login Items.
    static func openSystemSettings() {
        SMAppService.openSystemSettingsLoginItems()
    }
}
