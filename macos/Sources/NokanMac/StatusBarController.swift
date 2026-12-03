import AppKit

/// The menu bar icon with its menu.
final class StatusBarController: NSObject, NSMenuDelegate {
    /// Actions the menu triggers; implemented by the app delegate.
    struct Actions {
        let showWindow: () -> Void
        let reload: () -> Void
        let toggleLoginItem: () -> Void
        let toggleDockIcon: () -> Void
        let quit: () -> Void
    }

    private let statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let actions: Actions
    private let loginItemState: () -> NSControl.StateValue
    private let dockIconState: () -> NSControl.StateValue
    private var loginMenuItem: NSMenuItem?
    private var dockMenuItem: NSMenuItem?

    /// Creates the status item.
    ///
    /// - Parameters:
    ///   - actions: Callbacks for the menu items.
    ///   - loginItemState: Current state of "launch at login" for the checkmark.
    ///   - dockIconState: Current state of "show in Dock" for the checkmark.
    init(actions: Actions, loginItemState: @escaping () -> NSControl.StateValue, dockIconState: @escaping () -> NSControl.StateValue) {
        self.actions = actions
        self.loginItemState = loginItemState
        self.dockIconState = dockIconState
        super.init()

        if let button = statusItem.button {
            let image = NSImage(systemSymbolName: "rectangle.split.3x1", accessibilityDescription: "Nokan")
            image?.isTemplate = true
            button.image = image
            button.imagePosition = .imageLeft
            button.toolTip = "Nokan"
        }
        statusItem.menu = buildMenu()
    }

    /// Shows the number of unread notifications next to the icon.
    ///
    /// - Parameter count: Unread count; `0` hides it, `nil` shows a dot.
    func setUnread(_ count: Int?) {
        guard let button = statusItem.button else { return }
        switch count {
        case .some(0): button.title = ""
        case .some(let value): button.title = " \(value)"
        case .none: button.title = " •"
        }
    }

    // MARK: Menu

    private func buildMenu() -> NSMenu {
        let menu = NSMenu()
        menu.delegate = self
        menu.addItem(item("Otwórz Nokan (\(AppSettings.hotKeyLabel))", #selector(showWindow)))
        menu.addItem(item("Odśwież", #selector(reload)))
        menu.addItem(.separator())
        let login = item("Uruchamiaj przy logowaniu", #selector(toggleLoginItem))
        let dock = item("Pokazuj w Docku", #selector(toggleDockIcon))
        menu.addItem(login)
        menu.addItem(dock)
        menu.addItem(.separator())
        menu.addItem(item("Zakończ Nokan", #selector(quit), key: "q"))
        loginMenuItem = login
        dockMenuItem = dock
        return menu
    }

    private func item(_ title: String, _ action: Selector, key: String = "") -> NSMenuItem {
        let menuItem = NSMenuItem(title: title, action: action, keyEquivalent: key)
        menuItem.target = self
        return menuItem
    }

    func menuWillOpen(_ menu: NSMenu) {
        loginMenuItem?.state = loginItemState()
        dockMenuItem?.state = dockIconState()
    }

    @objc private func showWindow() { actions.showWindow() }
    @objc private func reload() { actions.reload() }
    @objc private func toggleLoginItem() { actions.toggleLoginItem() }
    @objc private func toggleDockIcon() { actions.toggleDockIcon() }
    @objc private func quit() { actions.quit() }
}
