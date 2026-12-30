# Android File Manager

[English](README.md) | [简体中文](README-CN.md)

## 🧩 Project Overview

**Android File Manager** is a Material Design 3 web-based & system-tray desktop file explorer for Android devices. It provides both **Python (Flask)** and **Node.js (Express)** backends, communicates with Android devices over **ADB (Android Debug Bridge)**, generates media thumbnails with **FFmpeg**, and delivers a responsive desktop & mobile UI with server-side index caching, multi-format previews, and batch file operations.

---

## 📸 Screenshots

### Device Connection & Live Status
![Device Connection](preview/connect_dark.png)

### Material Design 3 File Manager (Grid & List Views)
![Main File Manager](preview/main_grid_dark.png)

### Centered Preview Dialog & Mobile Responsive View
| Centered Preview Modal | Mobile View (`390×844`) |
| --- | --- |
| ![Preview Modal](preview/preview_modal_dark.png) | ![Mobile View](preview/mobile_view_dark.png) |

---

## ✨ Features

- 🔌 **Device Connection & Live Status**
  - Automatic ADB device scanning with **multi-device switching**, `unauthorized` prompts, and USB debugging setup guide
  - Live device brand/model, Android version, storage usage, battery level, and charging status
  - Real-time device screen capture preview with manual refresh & disconnect alert banner

- 🗂️ **Categories & Full File Explorer**
  - **Media & Categories**: Images, Videos, Audios, Documents, APKs, Archives (with automatic `stat` fallback when MediaStore reports `0 B`)
  - **File Manager**: Full internal storage browsing, breadcrumb navigation, parent directory button (`↑`), quick-access folder chips (`Download`, `DCIM`, `Pictures`, `Documents`, `PC`), and folder creation

- 🎨 **Material Design 3 UI & 7-Language Support**
  - **Material Design 3**: Authentic M3 Dark Theme (`#1C1B1F` surface hierarchy, `#D0BCFF` Tone 80 primary, pill indicators, `28px` dialogs) and clean Light Theme
  - **7 Built-in Languages**: 简体中文, English, 日本語, 한국어, Français, Deutsch, Español (auto-detected & persisted)
  - **Grid / List Views** with sticky sortable table headers, page-size selector (`36 / 72 / 120 / All`), instant search (`/`), and full **mobile responsiveness**

- ⚡ **Server-Side Index Cache**
  - Both Python and Node.js backends cache file lists in memory and `storage/<device_id>/.index_cache.json` for instant page reloads
  - Automatically invalidates cache on file changes and supports manual force-refresh (`refresh=1`)

- 👁️ **Centered Preview Modal & Lightbox**
  - **Images / Videos / Audios / Documents**: Centered M3 preview dialog with prev/next buttons (`←` / `→`) and mobile swipe gestures
  - **Images**: High-resolution preview + full-screen lightbox with zoom & rotate controls
  - **Video / Audio**: HTTP Range streaming playback with duration display and auto-stop on close
  - **Documents & Code**: Embedded PDF viewer and text/code preview (`.txt`, `.md`, `.json`, `.xml`, `.log`, etc.) with one-click copy

- 📤 **Smart Upload & Batch Operations**
  - **Auto-Classified & Folder Upload**: Upload individual files or entire folders (click or drag & drop); non-File-Manager uploads automatically route by file type to `/sdcard/PC/<type>/` while preserving folder hierarchy
  - **Skip Existing Files**: Batch pre-check via `/api/check_exists` skips files already on the device to prevent duplicates
  - **Per-File Progress & Resilience**: Individual file progress bars, queue auto-scroll, cancel support, and graceful error continuation
  - **Batch Actions**: Select current page or all pages (`Ctrl+A`), batch ZIP download, move/copy on device, and chunked batch delete with live progress

- 🖥️ **Desktop System Tray Mode**
  - Launches silently into the **system tray** without a console window and automatically opens your browser to the file manager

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

## 🚀 CI/CD Release Workflows

PC and Android releases are published independently via two GitHub Actions workflows:

- **PC Desktop (Windows & Linux `x64` / `arm64`)** — [`.github/workflows/release.yml`](.github/workflows/release.yml):
  ```bash
  git tag v1.0.0
  git push origin v1.0.0
  ```
- **Android Mobile App (Pure Kotlin LAN Server, no Python/ADB required)** — [`.github/workflows/release-android.yml`](.github/workflows/release-android.yml):
  ```bash
  git tag android-v1.0.0
  git push origin android-v1.0.0
  ```
  - Runs an embedded Kotlin HTTP server (`0.0.0.0:15001`, auto-incrementing `+1` if occupied) directly on Android over LAN.
  - LAN visitors must request authorization; a 6-digit code pops up in the phone's notification bar (**1-minute validity**), and post-authorization session duration is configurable inside the app (`15m` / `30m` / `1h` / `3h` / `24h` / `Permanent`).
- Both workflows also support manual dispatch from **Actions → Run workflow**.

---

## 🛠️ Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | HTML5 · CSS3 (Material Design 3 Light/Dark) · Vanilla JS (7-language i18n) |
| **Backend** | Python + Flask (`main.py`) · Node.js + Express (`main.js`) |
| **Desktop Tray** | `pystray` · `Pillow` · `Werkzeug` (`tray_app.py`) |
| **Device & Media** | ADB (Android Debug Bridge) · FFmpeg |
| **Packaging** | PyInstaller · Inno Setup (Win) · `dpkg-deb` (Linux) · GitHub Actions |

---

## 📜 License

[MIT License](LICENSE)
