#!/bin/bash
# Assemble Netscape Navigator.app from the local Electron distro and this chrome.
# Only the frontend files and assets the window actually uses are copied in.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ELECTRON_APP="$ROOT/node_modules/electron/dist/Electron.app"
DIST="$ROOT/dist"
APP="$DIST/Netscape Navigator.app"
RES="$APP/Contents/Resources"
PLIST="$APP/Contents/Info.plist"

if [ ! -d "$ELECTRON_APP" ]; then
  echo "Electron.app is missing. Run npm install in $ROOT" >&2
  exit 1
fi

mkdir -p "$DIST"
ditto "$ELECTRON_APP" "$APP"

mkdir -p "$RES/app/assets/ns4/slices" "$RES/app/assets/ns4/labels" "$RES/app/assets/ns4-tools" "$RES/app/assets/throbber"
ditto "$ROOT/main.js" "$RES/app/main.js"
ditto "$ROOT/preload.js" "$RES/app/preload.js"
ditto "$ROOT/preload-extensions.js" "$RES/app/preload-extensions.js"
ditto "$ROOT/privacy.js" "$RES/app/privacy.js"
ditto "$ROOT/extensions.js" "$RES/app/extensions.js"
ditto "$ROOT/extensions.html" "$RES/app/extensions.html"
ditto "$ROOT/extensions-ui.js" "$RES/app/extensions-ui.js"
ditto "$ROOT/chrome.html" "$RES/app/chrome.html"
ditto "$ROOT/chrome.css" "$RES/app/chrome.css"
ditto "$ROOT/chrome.js" "$RES/app/chrome.js"
ditto "$ROOT/start.html" "$RES/app/start.html"
ditto "$ROOT/guide.html" "$RES/app/guide.html"
ditto "$ROOT/package.json" "$RES/app/package.json"

ditto "$ROOT/assets/ns4/home-page.png" "$RES/app/assets/ns4/home-page.png"
ditto "$ROOT/assets/ns4/netscape.png" "$RES/app/assets/ns4/netscape.png"
ditto "$ROOT/assets/ns4/slices" "$RES/app/assets/ns4/slices"
for name in back forward reload home search netscape print security stop; do
  ditto "$ROOT/assets/ns4/labels/$name.png" "$RES/app/assets/ns4/labels/$name.png"
  ditto "$ROOT/assets/ns4/labels/$name-disabled.png" "$RES/app/assets/ns4/labels/$name-disabled.png"
done
for name in back forward reload home search print stop unlock lock; do
  ditto "$ROOT/assets/ns4-tools/$name.png" "$RES/app/assets/ns4-tools/$name.png"
  if [ -f "$ROOT/assets/ns4-tools/$name-disabled.png" ]; then
    ditto "$ROOT/assets/ns4-tools/$name-disabled.png" "$RES/app/assets/ns4-tools/$name-disabled.png"
  fi
done
ditto "$ROOT/assets/throbber" "$RES/app/assets/throbber"

if [ -f "$ROOT/assets/Navigator.icns" ]; then
  ditto "$ROOT/assets/Navigator.icns" "$RES/app/assets/Navigator.icns"
  ditto "$ROOT/assets/Navigator.icns" "$RES/Navigator.icns"
fi

/usr/libexec/PlistBuddy -c "Set :CFBundleName Netscape Navigator" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName Netscape Navigator" "$PLIST" || \
  /usr/libexec/PlistBuddy -c "Add :CFBundleDisplayName string Netscape Navigator" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier com.netscape.navigator" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleIconFile Navigator" "$PLIST" || \
  /usr/libexec/PlistBuddy -c "Add :CFBundleIconFile string Navigator" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString 4.08" "$PLIST" || true
/usr/libexec/PlistBuddy -c "Set :CFBundleVersion 4.08" "$PLIST" || true

# Ad-hoc sign so the local build can launch on this Mac.
codesign --force --deep --sign - "$APP"

echo "Built $APP"
