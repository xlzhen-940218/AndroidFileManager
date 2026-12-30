# tray_app.py - Android File Manager Desktop Tray Launcher
import logging
import os
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

from PIL import Image, ImageDraw
from werkzeug.serving import make_server

import main

DEFAULT_HOST = '127.0.0.1'
DEFAULT_PORT = 5001
APP_TITLE = 'Android 文件管理器'


def setup_logging():
    main.ensure_directory(main.DATA_DIR)
    log_file = os.path.join(main.DATA_DIR, 'app.log')
    handlers = [logging.FileHandler(log_file, encoding='utf-8')]
    if not getattr(sys, 'frozen', False):
        handlers.append(logging.StreamHandler(sys.stdout))
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s [%(levelname)s] %(name)s: %(message)s',
        handlers=handlers,
        force=True
    )


logger = logging.getLogger('TrayLauncher')


def is_existing_instance_running(host: str, port: int) -> bool:
    """检查是否已有本应用实例在运行"""
    try:
        with urllib.request.urlopen(f'http://{host}:{port}/api/get_device', timeout=1.2) as resp:
            return resp.status == 200
    except Exception:
        return False


def find_available_port(host: str, preferred_port: int) -> int:
    for port in [preferred_port, *range(preferred_port + 1, preferred_port + 20)]:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind((host, port))
                return port
            except OSError:
                continue
    return 0


def wait_for_server(host: str, port: int, timeout: float = 8.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.3)
            if s.connect_ex((host, port)) == 0:
                return True
        time.sleep(0.15)
    return False


def get_target_url(host: str, port: int, prefer_file_manager: bool = True) -> str:
    base = f'http://{host}:{port}'
    if prefer_file_manager:
        try:
            dev_info = main.get_adb_devices()
            devices = dev_info.get('devices') or []
            if len(devices) == 1:
                return f'{base}/index.html?id={devices[0]}'
        except Exception:
            pass
    return f'{base}/'


def open_browser(host: str, port: int, prefer_file_manager: bool = True):
    url = get_target_url(host, port, prefer_file_manager=prefer_file_manager)
    logger.info('正在打开浏览器: %s', url)
    webbrowser.open(url)


def open_local_folder(folder_path: str):
    main.ensure_directory(folder_path)
    try:
        if sys.platform == 'win32':
            os.startfile(folder_path)
        elif sys.platform == 'darwin':
            subprocess.Popen(['open', folder_path])
        else:
            subprocess.Popen(['xdg-open', folder_path])
    except Exception as e:
        logger.error('打开目录失败: %s', e)


def restart_adb_server():
    def _worker():
        try:
            main.run_adb_command(['kill-server'], timeout=10, check=False)
            main.run_adb_command(['start-server'], timeout=15, check=False)
            logger.info('ADB 服务已重启')
        except Exception as e:
            logger.error('重启 ADB 服务失败: %s', e)

    threading.Thread(target=_worker, daemon=True).start()


def load_tray_icon() -> Image.Image:
    icon_path = os.path.join(main.RESOURCE_DIR, 'assets', 'icon.png')
    if os.path.exists(icon_path):
        try:
            return Image.open(icon_path).convert('RGBA')
        except Exception as e:
            logger.warning('加载图标失败，使用内置绘制图标: %s', e)

    size = 64
    img = Image.new('RGBA', (size, size), (79, 70, 229, 255))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle([(10, 18), (54, 50)], radius=8, fill=(255, 255, 255, 255))
    return img


class ServerThread(threading.Thread):
    def __init__(self, host: str, port: int):
        super().__init__(daemon=True)
        self.server = make_server(host, port, main.app, threaded=True)
        self.port = self.server.server_port

    def run(self):
        logger.info('Flask 服务已启动于 http://%s:%s', DEFAULT_HOST, self.port)
        self.server.serve_forever()

    def shutdown(self):
        try:
            self.server.shutdown()
        except Exception:
            pass


def run_tray(server_thread: ServerThread, host: str, port: int):
    try:
        import pystray
    except Exception as e:
        logger.warning('无法加载 pystray (%s)，将保持后台服务运行', e)
        try:
            while server_thread.is_alive():
                time.sleep(1)
        except KeyboardInterrupt:
            server_thread.shutdown()
        return

    def on_open_manager(icon, item):
        open_browser(host, port, prefer_file_manager=True)

    def on_open_connect(icon, item):
        open_browser(host, port, prefer_file_manager=False)

    def on_open_storage(icon, item):
        open_local_folder(main.STORAGE_DIR)

    def on_restart_adb(icon, item):
        restart_adb_server()

    def on_quit(icon, item):
        logger.info('用户从托盘退出应用')
        server_thread.shutdown()
        icon.stop()

    menu = pystray.Menu(
        pystray.MenuItem('打开文件管理器', on_open_manager, default=True),
        pystray.MenuItem('设备连接页', on_open_connect),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem('打开本地缓存目录', on_open_storage),
        pystray.MenuItem('重启 ADB 服务', on_restart_adb),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem('退出', on_quit)
    )

    icon = pystray.Icon(
        'AndroidFileManager',
        load_tray_icon(),
        f'{APP_TITLE} (:{port})',
        menu
    )

    def _setup(tray_icon):
        tray_icon.visible = True
        if wait_for_server(host, port):
            open_browser(host, port, prefer_file_manager=True)

    try:
        icon.run(setup=_setup)
    except Exception as e:
        logger.error('系统托盘初始化失败 (%s)，回退为前台运行模式', e)
        if wait_for_server(host, port):
            open_browser(host, port, prefer_file_manager=True)
        try:
            while server_thread.is_alive():
                time.sleep(1)
        except KeyboardInterrupt:
            server_thread.shutdown()


def entry():
    setup_logging()

    # 若已有实例运行，直接打开浏览器并退出
    if is_existing_instance_running(DEFAULT_HOST, DEFAULT_PORT):
        logger.info('检测到已有实例在运行，直接打开浏览器')
        open_browser(DEFAULT_HOST, DEFAULT_PORT, prefer_file_manager=True)
        return

    # 立即初始化目录；依赖检查放后台线程避免阻塞启动
    main.init_runtime(auto_install_tools=False)
    threading.Thread(
        target=lambda: main.init_runtime(auto_install_tools=True),
        daemon=True
    ).start()

    port = find_available_port(DEFAULT_HOST, DEFAULT_PORT)
    server_thread = ServerThread(DEFAULT_HOST, port)
    server_thread.start()

    # 处理 SIGINT / SIGTERM
    def _handle_signal(signum, frame):
        server_thread.shutdown()
        os._exit(0)

    signal.signal(signal.SIGINT, _handle_signal)
    if hasattr(signal, 'SIGTERM'):
        signal.signal(signal.SIGTERM, _handle_signal)

    run_tray(server_thread, DEFAULT_HOST, server_thread.port)


if __name__ == '__main__':
    entry()
