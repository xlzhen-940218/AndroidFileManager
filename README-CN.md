# Android 文件管理器

[English](README.md) | [简体中文](README-CN.md)

## 🧩 项目简介

**Android 文件管理器** 是一款遵循 **Google Material Design 3** 规范的 Web 与桌面托盘安卓设备文件管理工具。后端同时提供 **Python (Flask)** 与 **Node.js (Express)** 两套完整实现，通过 **ADB (Android Debug Bridge)** 与安卓设备通信，结合 **FFmpeg** 生成图片与视频缩略图，支持服务端持久化缓存、多格式居中预览、文件夹智能上传与移动端响应式浏览。

---

## 📸 界面预览

### 设备连接与实时状态
![设备连接页](preview/connect_dark.png)

### Material Design 3 文件管理主界面
![主界面](preview/main_grid_dark.png)

### 居中预览弹窗与移动端适配
| 居中预览弹窗 | 移动端视图 (`390×844`) |
| --- | --- |
| ![预览弹窗](preview/preview_modal_dark.png) | ![移动端视图](preview/mobile_view_dark.png) |

---

## ✨ 核心功能

- 🔌 **设备连接与实时状态**
  - 自动扫描 ADB 设备，支持**多设备切换**、未授权（`unauthorized`）提醒及 USB 调试连接指引
  - 实时展示设备品牌型号、Android 版本、存储空间占用、电池电量与充电状态
  - 支持手机屏幕实时截图预览、手动刷新及断线重连提示

- 🗂️ **分类浏览与全盘文件管理**
  - **媒体与分类**：图片、视频、音频、文档、安装包（APK）、压缩包（自动通过 `stat` 补全 MediaStore 尚未索引的真实文件大小）
  - **文件管理**：内部存储全目录浏览、面包屑导航、返回上级（`↑`）、常用目录快捷跳转（`Download`、`DCIM`、`Pictures`、`Documents`、`PC`）及新建文件夹

- 🎨 **Material Design 3 界面与七国语言支持**
  - **Material Design 3**：暗色模式采用 M3 标准 Neutral Tone 6（`#1C1B1F`）与 Tone 80 主色（`#D0BCFF`），药丸导航指示器与 `28px` 大圆角弹窗，同时提供清爽浅色模式
  - **内置 7 国语言**：简体中文、English、日本語、한국어、Français、Deutsch、Español（自动识别浏览器语言并记忆选择）
  - **宫格 / 列表视图**：列表模式带可点击排序的粘性表头，支持每页条数切换（`36 / 72 / 120 / 全部`）、实时搜索（`/`）与完整的**移动端自适应布局**

- ⚡ **服务端索引缓存**
  - Python 与 Node.js 后端均将文件列表缓存在内存及 `storage/<device_id>/.index_cache.json` 中，刷新网页秒开
  - 文件增删改/上传后自动失效并刷新缓存，点击刷新按钮支持强制穿透更新（`refresh=1`）

- 👁️ **居中预览弹窗与全屏灯箱**
  - **图片 / 视频 / 音频 / 文档**：屏幕居中 M3 弹窗预览，支持 `<` / `>`、方向键及移动端**左右滑动手势**切换
  - **图片**：高清预览 + 全屏灯箱（支持放大、缩小、旋转）
  - **视频 / 音频**：支持 HTTP Range 断点流式播放，显示时长，关闭预览自动停止播放
  - **文档与文本**：支持 PDF 内嵌预览，以及 `.txt` / `.md` / `.json` / `.xml` / `.log` / 常见代码文件的文本预览与一键复制

- 📤 **智能分类上传与批量操作**
  - **自动分类与文件夹上传**：支持点击或拖拽文件/整个文件夹上传；在非「文件管理」视图下自动按文件自身类型归类至 `/sdcard/PC/<类型>/` 并保留子目录结构
  - **已存在文件自动跳过**：上传前通过 `/api/check_exists` 批量查重，跳过设备端已有文件避免重复
  - **单文件进度与容错**：队列每一项独立显示实时进度条与状态，支持中途取消与单文件失败续传
  - **批量操作**：支持全选本页 / 全选全部（`Ctrl+A`）、多选打包 ZIP 下载、设备端移动/复制，以及带实时进度条的分片批量删除

- 🖥️ **桌面托盘模式**
  - 双击安装包启动后自动驻留**系统托盘（Tray）**，无黑框后台运行并自动打开浏览器进入文件管理页

---

## 📦 下载安装

前往 GitHub **Releases** 页面下载对应平台与架构的安装包（支持 `x64` 与 `arm64`）：

| 平台 | 架构 | 安装包 | 便携版 |
| --- | --- | --- | --- |
| **Windows** | `x64` | `AndroidFileManager-Setup-win-x64.exe` | `AndroidFileManager-portable-win-x64.zip` |
| **Windows** | `arm64` | `AndroidFileManager-Setup-win-arm64.exe` | `AndroidFileManager-portable-win-arm64.zip` |
| **Linux** | `x64` | `AndroidFileManager-linux-x64.deb` | `AndroidFileManager-linux-x64.tar.gz` |
| **Linux** | `arm64` | `AndroidFileManager-linux-arm64.deb` | `AndroidFileManager-linux-arm64.tar.gz` |

- **Windows**：下载 `.exe` 安装包完成安装后双击启动，或解压 `.zip` 运行 `AndroidFileManager.exe`；程序会自动缩小至右下角系统托盘并打开浏览器。
- **Linux (.deb)**：
  ```bash
  sudo apt install ./AndroidFileManager-linux-x64.deb
  ```
- **Linux (.tar.gz)**：解压后运行 `./install.sh` 即可注册桌面快捷方式与命令 `android-file-manager`。

> 💡 使用前请确保手机已开启 **USB 调试** 并通过数据线连接电脑；首次运行若系统未安装 `adb` 或 `ffmpeg`，后端会尝试自动引导安装。

---

## 🔧 本地开发与源码运行

### 1. 环境准备
- 已连接开启 USB 调试的 Android 设备（可用 `adb devices` 验证）
- **ADB** (`platform-tools`) 与 **FFmpeg**

### 2. Python 启动方式（推荐）

```bash
python -m venv .venv

# Windows
.venv\Scripts\activate
# macOS / Linux
source .venv/bin/activate

pip install -r requirements.txt

# 启动 Web 服务 (http://localhost:5001)
python main.py

# 或以系统托盘桌面模式启动（自动打开浏览器）
python tray_app.py
```

### 3. Node.js 启动方式

```bash
npm install
node main.js
```

启动后在浏览器访问：`http://localhost:5001/`

---

## 🚀 自动构建与发布（PC / 安卓独立发布）

PC 桌面端与安卓移动端采用两套独立 GitHub Actions 工作流分别发布 Release：

- **PC 桌面端（Windows & Linux `x64` / `arm64`）** — [`.github/workflows/release.yml`](.github/workflows/release.yml)：
  ```bash
  git tag v1.0.0
  git push origin v1.0.0
  ```
- **安卓移动端（纯 Kotlin 原生局域网服务端，无需 Python/ADB）** — [`.github/workflows/release-android.yml`](.github/workflows/release-android.yml)：
  ```bash
  git tag android-v1.0.0
  git push origin android-v1.0.0
  ```
  - 在手机端直接运行原生 Kotlin HTTP 服务（默认 5 位数端口 `0.0.0.0:15001`，若端口被占用自动 `+1` 顺延），局域网内任意浏览器即可访问。
  - 访问需通过**通知栏 6 位授权码**验证（验证码 **1 分钟有效**），验证通过后的授权会话时长可在 App 内自由设置（`15 分钟` / `30 分钟` / `1 小时` / `3 小时` / `24 小时` / `永久`），支持随时一键撤销全部授权。
- 两套工作流均支持在 GitHub 仓库 **Actions → Run workflow** 中手动触发发布。

---

## 🛠️ 技术栈

| 模块 | 技术选型 |
| --- | --- |
| **前端** | 原生 HTML5 / CSS3 (Material Design 3 浅色 & 深色) / Vanilla JS (七国语言 i18n) |
| **后端** | Python + Flask (`main.py`) / Node.js + Express (`main.js`) |
| **桌面托盘** | `pystray` + `Pillow` + `Werkzeug` (`tray_app.py`) |
| **设备与媒体** | ADB (Android Debug Bridge) · FFmpeg |
| **打包发布** | PyInstaller · Inno Setup (Win) · `dpkg-deb` (Linux) · GitHub Actions |

---

## 📜 License

[MIT License](LICENSE)
