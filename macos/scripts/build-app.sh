#!/usr/bin/env bash
#
# Builds Nokan.app from the Swift package and signs it ad hoc (no Apple developer account needed).
#
# Usage:
#   macos/scripts/build-app.sh            # build into macos/build/Nokan.app
#   macos/scripts/build-app.sh --install  # build, copy to /Applications and open
#   macos/scripts/build-app.sh --release  # build and publish Nokan-macOS.zip as the latest GitHub release
#                                         # (the download in Settings points there; needs an authenticated gh)
#
# Requires macOS 13+ and Xcode or the Command Line Tools (xcode-select --install).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUILD_DIR="$ROOT/build"
APP="$BUILD_DIR/Nokan.app"
ICON_SOURCE="$ROOT/../public/android-chrome-512x512.png"

cd "$ROOT"
echo "Building release binary..."
swift build -c release
BIN_DIR="$(swift build -c release --show-bin-path)"

echo "Assembling $APP..."
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN_DIR/Nokan" "$APP/Contents/MacOS/Nokan"
cp "$ROOT/Resources/Info.plist" "$APP/Contents/Info.plist"

# Version 1.0.<commit count> so every build is distinguishable in "About".
if BUILD_NUMBER="$(git -C "$ROOT" rev-list --count HEAD 2>/dev/null)"; then
  /usr/libexec/PlistBuddy -c "Set :CFBundleVersion $BUILD_NUMBER" "$APP/Contents/Info.plist"
fi

echo "Generating icon..."
ICONSET="$BUILD_DIR/AppIcon.iconset"
rm -rf "$ICONSET"
mkdir -p "$ICONSET"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$ICON_SOURCE" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  sips -z "$double" "$double" "$ICON_SOURCE" --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"
rm -rf "$ICONSET"

echo "Signing ad hoc..."
codesign --force --deep --sign - "$APP"
codesign --verify --strict "$APP"

if [[ "${1:-}" == "--install" ]]; then
  echo "Installing to /Applications..."
  osascript -e 'tell application "Nokan" to quit' >/dev/null 2>&1 || true
  rm -rf /Applications/Nokan.app
  cp -R "$APP" /Applications/Nokan.app
  open /Applications/Nokan.app
fi

if [[ "${1:-}" == "--release" ]]; then
  VERSION="$(/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "$APP/Contents/Info.plist")"
  BUILD="$(/usr/libexec/PlistBuddy -c "Print :CFBundleVersion" "$APP/Contents/Info.plist")"
  TAG="macos-v$VERSION-$BUILD"
  ZIP="$BUILD_DIR/Nokan-macOS.zip"
  rm -f "$ZIP"
  ditto -c -k --keepParent "$APP" "$ZIP"
  echo "Publishing $TAG..."
  gh release create "$TAG" "$ZIP" --repo sevastijan/nokan --title "Nokan for macOS $VERSION ($BUILD)" \
    --notes "Native macOS client. Install steps: Settings in Nokan or macos/README.md." --latest
fi

echo "Done: $APP"
