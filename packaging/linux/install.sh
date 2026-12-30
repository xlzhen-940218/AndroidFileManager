#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_DIR="$HOME/.local/opt/android-file-manager"
BIN_DIR="$HOME/.local/bin"
APP_DIR="$HOME/.local/share/applications"
ICON_DIR="$HOME/.local/share/icons/hicolor/256x256/apps"

echo "Installing Android File Manager to $INSTALL_DIR ..."
rm -rf "$INSTALL_DIR"
mkdir -p "$INSTALL_DIR" "$BIN_DIR" "$APP_DIR" "$ICON_DIR"

cp -r "$SCRIPT_DIR/AndroidFileManager/"* "$INSTALL_DIR/"
chmod +x "$INSTALL_DIR/AndroidFileManager"

ln -sf "$INSTALL_DIR/AndroidFileManager" "$BIN_DIR/android-file-manager"

if [ -f "$INSTALL_DIR/_internal/assets/icon.png" ]; then
  cp "$INSTALL_DIR/_internal/assets/icon.png" "$ICON_DIR/android-file-manager.png"
elif [ -f "$SCRIPT_DIR/icon.png" ]; then
  cp "$SCRIPT_DIR/icon.png" "$ICON_DIR/android-file-manager.png"
fi

cat > "$APP_DIR/android-file-manager.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Android File Manager
Name[zh_CN]=Android 文件管理器
Comment=Web-based Android device file explorer via ADB
Comment[zh_CN]=基于 ADB 的安卓设备文件管理器
Exec=$INSTALL_DIR/AndroidFileManager
Icon=android-file-manager
Terminal=false
Categories=Utility;FileManager;
StartupNotify=false
EOF

chmod +x "$APP_DIR/android-file-manager.desktop"
update-desktop-database "$APP_DIR" 2>/dev/null || true

echo "Done! You can now launch 'Android File Manager' from your application menu or run 'android-file-manager'."
