import AppKit
import WebKit

/// Builds the main menu. Without an Edit menu, Command-C / V / X / A / Z do nothing in a web view.
enum MainMenu {
    /// Creates the menu bar for the app.
    ///
    /// - Returns: Menu to assign to `NSApp.mainMenu`.
    static func build() -> NSMenu {
        let main = NSMenu()
        main.addItem(submenu("Nokan", items: [
            item("O aplikacji Nokan", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
            .separator(),
            item("Ukryj Nokan", #selector(NSApplication.hide(_:)), "h"),
            item("Ukryj pozostałe", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            .separator(),
            item("Zakończ Nokan", #selector(NSApplication.terminate(_:)), "q"),
        ]))
        main.addItem(submenu("Edycja", items: [
            item("Cofnij", Selector(("undo:")), "z"),
            item("Powtórz", Selector(("redo:")), "z", [.command, .shift]),
            .separator(),
            item("Wytnij", #selector(NSText.cut(_:)), "x"),
            item("Kopiuj", #selector(NSText.copy(_:)), "c"),
            item("Wklej", #selector(NSText.paste(_:)), "v"),
            item("Zaznacz wszystko", #selector(NSText.selectAll(_:)), "a"),
        ]))
        main.addItem(submenu("Widok", items: [
            item("Odśwież", #selector(MainWindowController.reloadPage(_:)), "r"),
            item("Wstecz", #selector(WKWebView.goBack(_:)), "["),
            item("Dalej", #selector(WKWebView.goForward(_:)), "]"),
            .separator(),
            item("Powiększ", #selector(MainWindowController.zoomInPage(_:)), "+"),
            item("Pomniejsz", #selector(MainWindowController.zoomOutPage(_:)), "-"),
            item("Rzeczywisty rozmiar", #selector(MainWindowController.resetPageZoom(_:)), "0"),
            .separator(),
            item("Pełny ekran", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
        ]))
        let windowMenu = submenu("Okno", items: [
            item("Minimalizuj", #selector(NSWindow.performMiniaturize(_:)), "m"),
            item("Zamknij okno", #selector(NSWindow.performClose(_:)), "w"),
        ])
        main.addItem(windowMenu)
        NSApp.windowsMenu = windowMenu.submenu
        return main
    }

    private static func submenu(_ title: String, items: [NSMenuItem]) -> NSMenuItem {
        let menu = NSMenu(title: title)
        items.forEach { menu.addItem($0) }
        let holder = NSMenuItem(title: title, action: nil, keyEquivalent: "")
        holder.submenu = menu
        return holder
    }

    private static func item(
        _ title: String,
        _ action: Selector,
        _ key: String = "",
        _ modifiers: NSEvent.ModifierFlags = .command
    ) -> NSMenuItem {
        let menuItem = NSMenuItem(title: title, action: action, keyEquivalent: key)
        menuItem.keyEquivalentModifierMask = modifiers
        return menuItem
    }
}
