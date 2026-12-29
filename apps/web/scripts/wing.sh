#!/bin/sh
# Localix Wing's bundle, made just before Tauri packs Localix Code's (tauri.macos.conf.json, `beforeBundleCommand`), which
# then takes it in at Contents/Helpers. It is the program just built, under an id, a name and an icon of its own: macOS keeps
# what a person allows a program by its bundle. A bundle inside another is signed first and by itself, with the identity and
# the hardened runtime Tauri signs the outer one with (APPLE_SIGNING_IDENTITY; none, for this Mac alone).
set -eu
cd "$(dirname "$0")/../src-tauri"

profile=release
[ "${TAURI_ENV_DEBUG:-false}" = true ] && profile=debug
built=${CARGO_TARGET_DIR:-target}
program=$built/$profile/localix-code
# A build for a named target has a folder of its own: the program just built is the newer one.
named=$built/${TAURI_ENV_TARGET_TRIPLE:-none}/$profile/localix-code
[ "$named" -nt "$program" ] && program=$named
[ -f "$program" ] || { echo "wing.sh: no program at $program" >&2; exit 1; }

app="target/wing/Localix Wing.app"
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp "$program" "$app/Contents/MacOS/localix-wing"
cp wing/icon.icns "$app/Contents/Resources/icon.icns"
cp wing/Info.plist "$app/Contents/Info.plist"
version=$(plutil -extract version raw ../package.json)
plutil -insert CFBundleShortVersionString -string "$version" "$app/Contents/Info.plist"
plutil -insert CFBundleVersion -string "$version" "$app/Contents/Info.plist"

if [ -n "${APPLE_SIGNING_IDENTITY:-}" ]; then
  codesign --force --options runtime --timestamp --entitlements entitlements.plist --sign "$APPLE_SIGNING_IDENTITY" "$app"
else
  codesign --force --entitlements entitlements.plist --sign - "$app"
fi
codesign --verify --strict "$app"
