# Nokan for macOS

Native macOS shell around the Nokan web app (https://nokan.nkdlab.space). Personal client, not distributed through the App Store.

## What it does

| Feature | How |
|---|---|
| Own window, Dock icon, Cmd-Tab | AppKit window hosting `WKWebView`; closing the window only hides it |
| Native notifications | JS bridge replaces `window.Notification` and forwards to `UNUserNotificationCenter`; clicking a notification opens the window and fires the page's `onclick` |
| Unread counter | Dock badge and a counter next to the menu bar icon; reset when the window gets focus. `navigator.setAppBadge` also works |
| Menu bar icon | Open, reload, launch at login, show in Dock, quit |
| Global shortcut | `Option-Command-N` shows / hides the window (Carbon hot key, no Accessibility permission) |
| Launch at login | `SMAppService`, enabled on first launch, toggle in the menu bar |
| Stays signed in | Default `WKWebsiteDataStore` keeps cookies between launches |
| Links, downloads, uploads | External links open in the default browser; downloads go to `~/Downloads`; file pickers and `alert`/`confirm`/`prompt` are native |
| Opens Nokan links from other apps | Registers the `nokan://` scheme. With "Otwieraj linki w aplikacji" turned on in Nokan > Settings (per browser), a board or task link clicked in Slack or e-mail lands on `/open-in-app` in the browser, which launches the app on that page: `nokan://open/board/<id>?task=NG-12` |

The web app needs no changes: it keeps calling the standard Notification API.

macOS only hands https links to an app through Universal Links, which need a Developer ID signature. The app is signed ad hoc, so the browser does the hand-off instead; the first time, the browser asks whether it may open Nokan.

## Install

Option A, build locally (needs Xcode or `xcode-select --install`, macOS 13+):

```bash
cd macos
scripts/build-app.sh --install
```

Option B, use "Pobierz dla macOS" in Nokan > Settings (latest GitHub release), or the `Nokan-macOS` artifact of the "macOS client" GitHub Actions run. Unzip, move `Nokan.app` to `/Applications`, then once:

```bash
xattr -dr com.apple.quarantine /Applications/Nokan.app
```

The app is signed ad hoc, so without that command Gatekeeper refuses to open a downloaded copy.

On first launch allow notifications. If launch at login needs approval, macOS opens System Settings > General > Login Items.

Publish a new build for the Settings download (needs an authenticated `gh`):

```bash
cd macos
scripts/build-app.sh --release
```

## Design

The UI is the web app, so it follows the Nokan design system automatically. The few native surfaces (window background, offline page) use the same tokens in `Sources/NokanMac/DesignTokens.swift`; keep them in sync with `src/app/styles/globals.css`.

## Development

```bash
cd macos
swift test                    # unit tests of NokanCore (link policy, download names, bridge messages)
swift build && .build/debug/Nokan
defaults write space.nkdlab.nokan baseURL http://localhost:3000   # point the app at a local server
defaults delete space.nkdlab.nokan baseURL                        # back to production
```

Right-click > Inspect Element opens Web Inspector (macOS 13.3+).

| Path | Role |
|---|---|
| `Sources/NokanCore` | Foundation-only logic: `LinkPolicy`, `DownloadNaming`, `BridgeMessage`, `BridgeScript` (the injected JS) |
| `Sources/NokanMac` | AppKit shell: window, menu bar, notifications, hot key, login item |
| `scripts/build-app.sh` | Builds, assembles and signs `Nokan.app` |

## Known limits

- Notifications arrive while the app runs (it starts at login and lives in the menu bar). Web Push is not available in `WKWebView`, so nothing arrives after quitting the app.
- Google sign-in works because the app sends a Safari user agent. If Google ever blocks it, sign in with email and password or GitHub.
