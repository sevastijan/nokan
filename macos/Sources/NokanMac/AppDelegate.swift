import AppKit
import NokanCore

/// Wires the window, menu bar icon, notifications, global shortcut and login item together.
final class AppDelegate: NSObject, NSApplicationDelegate, MainWindowControllerDelegate {
    private var windowController: MainWindowController?
    private var statusBar: StatusBarController?
    private var hotKey: GlobalHotKey?
    private var activity: NSObjectProtocol?
    private let notifications = NotificationService()
    private var unreadCount = 0
    /// Page from a `nokan://` link that arrived before the window existed (the link launched the app).
    private var pendingPage: URL?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.mainMenu = MainMenu.build()
        applyDockPolicy()

        let controller = MainWindowController(permission: .default)
        controller.delegate = self
        windowController = controller

        statusBar = StatusBarController(
            actions: .init(
                showWindow: { [weak self] in self?.windowController?.show() },
                reload: { [weak self] in self?.windowController?.reload() },
                toggleLoginItem: { [weak self] in self?.toggleLoginItem() },
                toggleDockIcon: { [weak self] in self?.toggleDockIcon() },
                quit: { NSApp.terminate(nil) }
            ),
            loginItemState: { LoginItem.isEnabled ? .on : .off },
            dockIconState: { AppSettings.showInDock ? .on : .off }
        )

        notifications.onClick = { [weak self] id, url in
            self?.windowController?.handleNotificationClick(id: id, url: url)
        }
        requestNotificationPermission()

        hotKey = GlobalHotKey(keyCode: AppSettings.hotKeyCode, modifiers: AppSettings.hotKeyModifiers) { [weak self] in
            self?.windowController?.toggle()
        }
        if hotKey == nil { NSLog("Nokan: shortcut \(AppSettings.hotKeyLabel) is taken by another app") }

        // App Nap would throttle the hidden page and delay realtime notifications.
        activity = ProcessInfo.processInfo.beginActivity(
            options: [.userInitiatedAllowingIdleSystemSleep],
            reason: "Keep Nokan realtime notifications alive"
        )

        enableLoginItemOnFirstLaunch()
        if let page = pendingPage {
            pendingPage = nil
            controller.open(page)
        } else {
            controller.loadHome()
        }
        controller.show()
    }

    /// Opens `nokan://` links, e.g. from the web app's hand-off page for links clicked in Slack.
    func application(_ application: NSApplication, open urls: [URL]) {
        guard let page = urls.lazy.compactMap({ DeepLink.resolve($0, baseURL: AppSettings.baseURL) }).first else { return }
        guard let controller = windowController else {
            pendingPage = page
            return
        }
        controller.open(page)
        controller.show()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        windowController?.show()
        return true
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }

    // MARK: MainWindowControllerDelegate

    func mainWindow(_ controller: MainWindowController, didReceive message: BridgeMessage) {
        switch message {
        case let .notify(id, title, body, tag, url):
            notifications.show(id: id, title: title, body: body, tag: tag, url: url)
            if !(NSApp.isActive && controller.window?.isKeyWindow == true) {
                unreadCount += 1
                setBadge(unreadCount)
            }
        case let .closeNotification(id, tag):
            notifications.remove(id: id, tag: tag)
        case .requestPermission:
            requestNotificationPermission()
        case let .badge(count):
            setBadge(count)
        }
    }

    func mainWindowDidBecomeKey(_ controller: MainWindowController) {
        unreadCount = 0
        setBadge(0)
    }

    // MARK: Private

    private func requestNotificationPermission() {
        notifications.requestAuthorization { [weak self] permission in
            self?.windowController?.updatePermission(permission)
        }
    }

    /// Updates the Dock badge and the menu bar counter.
    ///
    /// - Parameter count: `0` clears, `nil` shows a dot.
    private func setBadge(_ count: Int?) {
        switch count {
        case .some(0): NSApp.dockTile.badgeLabel = nil
        case .some(let value): NSApp.dockTile.badgeLabel = String(value)
        case .none: NSApp.dockTile.badgeLabel = "•"
        }
        statusBar?.setUnread(count)
    }

    private func applyDockPolicy() {
        NSApp.setActivationPolicy(AppSettings.showInDock ? .regular : .accessory)
    }

    private func toggleDockIcon() {
        AppSettings.showInDock.toggle()
        applyDockPolicy()
        windowController?.show()
    }

    private func toggleLoginItem() {
        do {
            try LoginItem.setEnabled(!LoginItem.isEnabled)
            if LoginItem.requiresApproval { LoginItem.openSystemSettings() }
        } catch {
            let alert = NSAlert(error: error)
            alert.messageText = "Nie udało się zmienić uruchamiania przy logowaniu"
            alert.runModal()
        }
    }

    private func enableLoginItemOnFirstLaunch() {
        guard !AppSettings.loginItemConfigured else { return }
        AppSettings.loginItemConfigured = true
        do {
            try LoginItem.setEnabled(true)
        } catch {
            NSLog("Nokan: could not enable launch at login: \(error.localizedDescription)")
        }
    }
}
