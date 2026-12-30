# Android File Manager

[English](README.md) | [简体中文](README-CN.md)

## 🧩 Project Overview

**Android File Manager** is a Material Design 3 file management suite for Android devices, available in **two modes**:
1. **PC Desktop & Web Mode (USB / ADB)**: Provides both **Python (Flask)** and **Node.js (Express)** backends with a desktop system-tray launcher, communicating over **ADB** with **FFmpeg** thumbnail generation.
2. **Standalone Android App Mode (Wireless LAN, Pure Kotlin)**: Runs a native Kotlin HTTP server directly on your phone — **no Python, no ADB, and no USB cable required**. Any device on the same LAN can manage your phone's files in a browser after notification-bar 6-digit code authorization.

---

## 📸 Screenshots

### Device Connection & Live Status
![Device Connection](preview/connect_dark.png)

### Material Design 3 File Manager (Grid & List Views)
![Main File Manager](preview/main_grid_dark.png)

### Centered Preview Modal
![Preview Modal](preview/preview_modal_dark.png)

### Android Native App & Mobile Web View
| Android Native App (Kotlin LAN Server) | Mobile Responsive Web View |
| :---: | :---: |
| <img src="preview/android_app.png" width="320" alt="Android Native App" /> | <img src="preview/mobile_view_dark.png" width="320" alt="Mobile Web View" /> |

---

## ✨ Features

- 📱 **Standalone Android App (Pure Kotlin LAN Server)**
  - **Zero PC Dependencies**: Built natively in Kotlin with an embedded NanoHTTPD server — no Python runtime or ADB required
  - **Smart 5-Digit Port**: Defaults to port `15001` and automatically increments (`+1`) if occupied
  - **Notification-Bar Scoped Authorization**: Incoming LAN visitors must request access; a 6-digit code pops up in the phone's notification bar (**5-minute validity**). You can also generate multiple independent **scoped auth codes** inside the app — restricting each visitor to **Full Access**, **Specific Categories** (e.g., Images only), or **Specific Folders (multiple folders supported)** via the built-in folder browser. Session validity supports `30 min` / `1 hour` / `2 hours` / `5 hours` / `12 hours` / `24 hours` / `Permanent`, with per-session scope editing, one-tap revocation, and **per-device preference memory** (returning devices automatically reuse their last granted scope and duration)
  - **Full 7-Language Mobile i18n**: Native Android resources (`values-*`) follow system language automatically, and the LAN authorization page (`auth.html`) includes a 7-language switcher synced with the Web UI

- 🔌 **PC Device Connection & Live Status (ADB)**
  - Automatic ADB device scanning with **multi-device switching**, `unauthorized` prompts, and USB debugging setup guide
  - Live device brand/model, Android version, storage usage, battery level, and charging status
  - Real-time device screen capture preview with manual refresh & disconnect alert banner

- ⚡ **True Server-Side Pagination & Index Cache**
  - **Fast with Thousands of Files**: Python, Node.js, and Android Kotlin backends all support true server-side pagination (`page`, `page_size`), sorting (`sort`, `order`), and search (`q`) so large galleries load instantaneously
  - **Persistent Index Cache**: Caches file indices in memory and `storage/<device_id>/.index_cache.json` on PC, automatically invalidating on file changes and supporting manual force-refresh (`refresh=1`)

- 🗂️ **Categories & Full File Explorer**
  - **Media & Categories**: Images, Videos, Audios, Documents, APKs, Archives (with automatic `stat` fallback when MediaStore reports `0 B`)
  - **File Manager**: Full internal storage browsing, breadcrumb navigation, parent directory button (`↑`), quick-access folder chips (`Download`, `DCIM`, `Pictures`, `Documents`, `PC`), and folder creation

- 🎨 **Material Design 3 UI & 7-Language Support**
  - **Material Design 3**: Authentic M3 Dark Theme (`#1C1B1F` surface hierarchy, `#D0BCFF` Tone 80 primary, pill indicators, `28px` dialogs) and clean Light Theme
  - **7 Built-in Languages**: 简体中文, English, 日本語, 한국어, Français, Deutsch, Español (auto-detected & persisted across both Web UI and Android App)
  - **Grid / List Views** with sticky sortable table headers, page-size selector (`36 / 72 / 120 / All`), instant search (`/`), and full **mobile responsiveness**

- 👁️ **Centered Preview Modal & Lightbox**
  - **Images / Videos / Audios / Documents**: Centered M3 preview dialog with prev/next buttons (`←` / `→`) and mobile swipe gestures
  - **Images**: High-resolution preview + full-screen lightbox with zoom & rotate controls
  - **Video / Audio**: HTTP Range streaming playback with duration display and auto-stop on close
  - **Documents & Code**: Embedded PDF viewer and text/code preview (`.txt`, `.md`, `.json`, `.xml`, `.log`, etc.) with one-click copy

- 📤 **Smart Upload & Batch Operations**
  - **Auto-Classified & Folder Upload**: Upload individual files or entire folders (click or drag & drop); non-File-Manager uploads automatically route by file type to `/sdcard/PC/<type>/` (PC mode) or `/sdcard/Uploads/<type>/` (Android LAN mode) while preserving folder hierarchy
  - **Skip Existing Files**: Batch pre-check via `/api/check_exists` skips files already on the device to prevent duplicates
  - **Per-File Progress & Resilience**: Individual file progress bars, queue auto-scroll, cancel support, and graceful error continuation
  - **Batch Actions**: Select current page or all pages (`Ctrl+A`), batch ZIP download, move/copy on device, and chunked batch delete with live progress

- 🖥️ **Desktop System Tray Mode**
  - Launches silently into the **system tray** without a console window and automatically opens your browser to the file manager

---

## 📦 Download & Install

Prebuilt binaries for **Windows**, **Linux** (`x64` & `arm64`), and **Android** are published on the GitHub **Releases** page:

| Platform | Architecture | Installer / Package | Portable |
| --- | --- | --- | --- |
| **Android** | Universal (API 24+) | `AndroidFileManager-android-v*.apk` | — |
| **Windows** | `x64` | `AndroidFileManager-Setup-win-x64.exe` | `AndroidFileManager-portable-win-x64.zip` |
| **Windows** | `arm64` | `AndroidFileManager-Setup-win-arm64.exe` | `AndroidFileManager-portable-win-arm64.zip` |
| **Linux** | `x64` | `AndroidFileManager-linux-x64.deb` | `AndroidFileManager-linux-x64.tar.gz` |
| **Linux** | `arm64` | `AndroidFileManager-linux-arm64.deb` | `AndroidFileManager-linux-arm64.tar.gz` |

- **Android**: Install the APK, grant **All Files Access** & **Notifications** permissions, toggle the server switch, and open the displayed LAN URL (`http://<phone-ip>:15001`) from any browser on your local network.
- **Windows**: Run the `.exe` installer (or extract the `.zip` and run `AndroidFileManager.exe`). The app minimizes to the system tray and opens the browser automatically.
- **Linux (.deb)**:
  ```bash
  sudo apt install ./AndroidFileManager-linux-x64.deb
  ```
- **Linux (.tar.gz)**: Extract and run `./install.sh` to register the desktop entry and `android-file-manager` command.

> 💡 For PC USB mode, make sure **USB Debugging** is enabled on your Android device. If `adb` or `ffmpeg` is missing on first launch, the backend will attempt to guide/install them automatically.

---

## 🔧 Run from Source

### 1. Prerequisites (PC Mode)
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

### 4. Android App (Kotlin)

Open the [`android/`](android/) directory in Android Studio (JDK 17 / Gradle 8.9), or build via Gradle:

```bash
cd android
./gradlew assembleRelease
```

---

## 🚀 CI/CD Release Workflows

PC and Android releases are published independently via two GitHub Actions workflows:

- **PC Desktop (Windows & Linux `x64` / `arm64`)** — [`.github/workflows/release.yml`](.github/workflows/release.yml):
  ```bash
  git tag v1.0.0
  git push origin v1.0.0
  ```
- **Android Mobile App (Pure Kotlin LAN Server)** — [`.github/workflows/release-android.yml`](.github/workflows/release-android.yml):
  ```bash
  git tag android-v1.0.0
  git push origin android-v1.0.0
  ```
- Both workflows also support manual dispatch from **Actions → Run workflow**.

---

## 🛠️ Tech Stack

| Layer | Technology |
| --- | --- |
| **Web Frontend** | HTML5 · CSS3 (Material Design 3 Light/Dark) · Vanilla JS (7-language i18n) |
| **PC Backends** | Python + Flask (`main.py`) · Node.js + Express (`main.js`) |
| **Android App** | Pure Kotlin · NanoHTTPD · Material Design 3 · Foreground Service · 7-language i18n |
| **Desktop Tray** | `pystray` · `Pillow` · `Werkzeug` (`tray_app.py`) |
| **Device & Media** | ADB (Android Debug Bridge) · FFmpeg |
| **Packaging & CI** | PyInstaller · Inno Setup (Win) · `dpkg-deb` (Linux) · Gradle (Android) · GitHub Actions |

---

## 📜 License

[MIT License](LICENSE)
