#!/bin/bash
# Assemble Netscape Navigator.app from the installed Electron and this source.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ELECTRON_APP="$ROOT/node_modules/electron/dist/Electron.app"
APP="$ROOT/dist/Netscape Navigator.app"
CODE="$APP/Contents/Resources/app"
PLIST="$APP/Contents/Info.plist"

if [ ! -d "$ELECTRON_APP" ]; then
  echo "Electron.app is missing. Run npm install in $ROOT" >&2
  exit 1
fi

# Start clean so files from an older build or engine never linger.
rm -rf "$APP"
mkdir -p "$ROOT/dist"
ditto "$ELECTRON_APP" "$APP"
rm -f "$APP/Contents/Resources/default_app.asar"
mkdir -p "$CODE"
for item in src ui assets package.json; do
  ditto "$ROOT/$item" "$CODE/$item"
done
# Runtime dependencies only; Electron itself is the app around them.
(cd "$ROOT" && npm ls --omit=dev --all --parseable) | tail -n +2 | while read -r module; do
  ditto "$module" "$CODE/${module#"$ROOT/"}"
done
ditto "$ROOT/assets/Navigator.icns" "$APP/Contents/Resources/Navigator.icns"

set_plist() { plutil -replace "$1" "$2" "$3" "$PLIST"; }
set_plist CFBundleName -string "Netscape Navigator"
set_plist CFBundleDisplayName -string "Netscape Navigator"
set_plist CFBundleIdentifier -string com.netscape.navigator
set_plist CFBundleIconFile -string Navigator.icns
set_plist CFBundleShortVersionString -string 7.02
set_plist CFBundleVersion -string 7.02
set_plist NSCameraUsageDescription -string "Web pages you allow can use the camera."
set_plist NSMicrophoneUsageDescription -string "Web pages you allow can use the microphone."
set_plist NSLocationUsageDescription -string "Web pages you allow can see your location."
set_plist NSLocationWhenInUseUsageDescription -string "Web pages you allow can see your location."
# Lets macOS offer Navigator as the default browser and open saved pages in it.
set_plist CFBundleURLTypes -json '[{"CFBundleURLName":"Web site","CFBundleTypeRole":"Viewer","CFBundleURLSchemes":["http","https"]}]'
set_plist CFBundleDocumentTypes -json '[{"CFBundleTypeName":"Web page","CFBundleTypeRole":"Viewer","LSHandlerRank":"Alternate","LSItemContentTypes":["public.html","public.xhtml","com.adobe.pdf","public.svg-image"]}]'
plutil -remove CFBundleIconName "$PLIST" 2>/dev/null || true

# Ad-hoc sign so the local build can launch on this Mac.
codesign --force --deep --sign - "$APP" 2>/dev/null
codesign --verify --deep "$APP"

echo "Built $APP"
