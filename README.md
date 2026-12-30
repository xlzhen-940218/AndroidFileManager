# Android File Manager

[English](README.md) | [简体中文](README-CN.md)

## 🧩 Project Overview

**Android File Manager** is a modern web-based & system-tray desktop file explorer for Android devices. It provides both **Python (Flask)** and **Node.js (Express)** backends, communicates with Android devices over **ADB (Android Debug Bridge)**, generates media thumbnails with **FFmpeg**, and delivers a responsive UI with multi-format previews and batch file operations.

---

## ✨ Features

- 🔌 **Device Connection & Live Status**
  - Automatic ADB device scanning with **multi-device switching**, `unauthorized` prompts, and USB debugging setup guide
  - Live device brand/model, Android version, storage usage, battery level, and charging status
  - Real-time device screen capture preview with manual refresh

- 🗂️ **Categories & Full File Explorer**
  - **Media & Categories**: Images, Videos, Audios, Documents, APKs, Archives
  - **File Manager**: Full internal storage browsing, breadcrumb navigation, and folder creation

- 🎨 **Modern UI & 7-Language Support**
  - **7 Built-in Languages**: 简体中文, English, 日本語, 한국어, Français, Deutsch, Español (auto-detected & persisted)
  - **Light / Dark Theme** toggle, **Grid / List View**, sorting by **Date / Name / Size**, and instant search (shortcut `/`)
  - Context menu, multi-select batch download / batch delete, and configurable local cache/export directory

- 👁️ **Multi-format Inline Preview & Lightbox**
  - **Images**: High-resolution preview + full-screen lightbox (`←` / `→` navigation, `Esc` to close)
  - **Video / Audio**: HTTP Range streaming playback with duration display and auto-stop on drawer close
  - **Documents & Code**: Embedded PDF viewer and text/code preview (`.txt`, `.md`, `.json`, `.xml`, `.log`, etc.) with one-click copy

- 📤 **Drag & Drop Upload Queue**
  - Drop files anywhere on the window or inside the upload modal
  - Multi-file upload queue, overall progress bar, and automatic Android media scanner refresh

- 🖥️ **Desktop System Tray Mode**
  - Launches silently into the **system tray** without a console window and automatically opens your browser to the file manager
  - Tray menu for quick access to File Manager, Device Connection, Local Cache Folder, and ADB Server Restart

---

## 📦 Download & Install

Prebuilt binaries for **Windows** and **Linux** (`x64` and `arm64`) are available on the GitHub **Releases** page:

| Platform | Architecture | Installer | Portable |
| --- | --- | --- | --- |
| **Windows** | `x64` | `AndroidFileManager-Setup-win-x64.exe` | `AndroidFileManager-portable-win-x64.zip` |
| **Windows** | `arm64` | `AndroidFileManager-Setup-win-arm64.exe` | `AndroidFileManager-portable-win-arm64.zip` |
| **Linux** | `x64` | `AndroidFileManager-linux-x64.deb` | `AndroidFileManager-linux-x64.tar.gz` |
| **Linux** | `arm64` | `AndroidFileManager-linux-arm64.deb` | `AndroidFileManager-linux-arm64.tar.gz` |

- **Windows**: Run the `.exe` installer (or extract the `.zip` and run `AndroidFileManager.exe`). The app minimizes to the system tray and opens the browser automatically.
- **Linux (.deb)**:
  ```bash
  sudo apt install ./AndroidFileManager-linux-x64.deb
  ```
- **Linux (.tar.gz)**: Extract and run `./install.sh` to register the desktop entry and `android-file-manager` command.

> 💡 Make sure **USB Debugging** is enabled on your Android device before connecting. If `adb` or `ffmpeg` is missing on first launch, the backend will attempt to guide/install them automatically.

---

## 🔧 Run from Source

### 1. Prerequisites
- Android device with **USB Debugging** enabled (`adb devices`)
- **ADB** (`platform-tools`) and **FFmpeg**

### 2. Python Backend (Recommended)

```bash
python -m venv .venv

# Windows
.venv\Scripts\activate
# macOS / Linux
source .venv/bin/activate

pip install -r requirements.txt

# Start web server (http://localhost:5001)
python main.py

# Or start desktop tray launcher (auto-opens browser)
python tray_app.py
```

### 3. Node.js Backend

```bash
npm install
node main.js
```

Open `http://localhost:5001/` in your browser.

---

## 🚀 CI/CD Release Workflow

GitHub Actions workflow [`.github/workflows/release.yml`](.github/workflows/release.yml) builds natively on `windows-latest`, `windows-11-arm`, `ubuntu-24.04`, and `ubuntu-24.04-arm`, then publishes all packages to GitHub Releases:

- **Tag push**:
  ```bash
  git tag v1.0.0
  git push origin v1.0.0
  ```
- **Manual dispatch**: Run `Actions → Build and Release → Run workflow` with a version tag (e.g. `v1.0.0`).

---

## 🛠️ Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | HTML5 · CSS3 (Light/Dark tokens) · Vanilla JS (7-language i18n) |
| **Backend** | Python + Flask (`main.py`) · Node.js + Express (`main.js`) |
| **Desktop Tray** | `pystray` · `Pillow` · `Werkzeug` (`tray_app.py`) |
| **Device & Media** | ADB (Android Debug Bridge) · FFmpeg |
| **Packaging** | PyInstaller · Inno Setup (Win) · `dpkg-deb` (Linux) · GitHub Actions |

---

## 📜 License

[MIT License](LICENSE)
