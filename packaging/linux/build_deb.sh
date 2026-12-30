#!/usr/bin/env bash
set -euo pipefail

ARCH_LABEL="${1:?Usage: build_deb.sh <x64|arm64> <version>}"
VERSION="${2:-1.0.0}"
VERSION="${VERSION#v}"

if [ "$ARCH_LABEL" = "x64" ]; then
  DEB_ARCH="amd64"
else
  DEB_ARCH="arm64"
fi

PKG_ROOT="build_deb/android-file-manager_${VERSION}_${DEB_ARCH}"
rm -rf "$PKG_ROOT"
mkdir -p \
  "$PKG_ROOT/DEBIAN" \
  "$PKG_ROOT/opt/android-file-manager" \
  "$PKG_ROOT/usr/bin" \
  "$PKG_ROOT/usr/share/applications" \
  "$PKG_ROOT/usr/share/icons/hicolor/256x256/apps"

cp -r dist/AndroidFileManager/* "$PKG_ROOT/opt/android-file-manager/"
chmod +x "$PKG_ROOT/opt/android-file-manager/AndroidFileManager"
ln -sf /opt/android-file-manager/AndroidFileManager "$PKG_ROOT/usr/bin/android-file-manager"

cp assets/icon.png "$PKG_ROOT/usr/share/icons/hicolor/256x256/apps/android-file-manager.png"
cp packaging/linux/android-file-manager.desktop "$PKG_ROOT/usr/share/applications/android-file-manager.desktop"

cat > "$PKG_ROOT/DEBIAN/control" <<EOF
Package: android-file-manager
Version: ${VERSION}
Section: utils
Priority: optional
Architecture: ${DEB_ARCH}
Maintainer: AndroidFileManager
Recommends: android-tools-adb, ffmpeg
Description: Android File Manager
 Web-based Android device file explorer via ADB with system tray launcher.
EOF

mkdir -p release_artifacts
dpkg-deb --build --root-owner-group "$PKG_ROOT" "release_artifacts/AndroidFileManager-linux-${ARCH_LABEL}.deb"
echo "Built release_artifacts/AndroidFileManager-linux-${ARCH_LABEL}.deb"
