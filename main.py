# main.py - Android File Manager (Flask Backend)
import hashlib
import json
import logging
import mimetypes
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import zipfile
from datetime import datetime
from functools import wraps
from pathlib import Path

from flask import Flask, Response, jsonify, make_response, render_template, request, send_file
from install_tools import install_adb, install_ffmpeg, verify_installation

# 常量定义（兼容 PyInstaller 打包后的只读资源目录与可写用户数据目录）
IS_FROZEN = getattr(sys, 'frozen', False)
RESOURCE_DIR = getattr(sys, '_MEIPASS', os.path.dirname(os.path.abspath(__file__)))
BASE_DIR = os.path.dirname(sys.executable) if IS_FROZEN else os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(str(Path.home()), 'AndroidFileManager') if IS_FROZEN else BASE_DIR
STORAGE_DIR = os.path.join(DATA_DIR, 'storage')
CACHE_DIR = os.path.join(DATA_DIR, '.cache_thumbnail')
UPLOADS_DIR = os.path.join(DATA_DIR, 'uploads')
SUBPROCESS_KWARGS = {'creationflags': subprocess.CREATE_NO_WINDOW} if sys.platform == 'win32' else {}
ADB_TIMEOUT = 3000  # 秒，考虑到大视频传输
MAX_TEXT_PREVIEW_BYTES = 512 * 1024  # 512KB

PROTECTED_PATHS = {'/', '/sdcard', '/sdcard/', '/storage', '/storage/', '/storage/emulated', '/storage/emulated/0', '/storage/emulated/0/'}

MEDIA_URIS = {
    'image': 'content://media/external/images/media',
    'video': 'content://media/external/video/media',
    'audio': 'content://media/external/audio/media',
    'file': 'content://media/external/file',
}

MEDIA_PROJECTIONS = {
    'image': '_id:_data:mime_type:_size:_display_name:width:height:date_added',
    'video': '_id:_data:mime_type:_size:_display_name:width:height:duration:date_added',
    'audio': '_id:_data:mime_type:_size:_display_name:duration:date_added',
    'file': '_id:_data:mime_type:_size:_display_name:date_added',
}

DOCUMENT_EXTENSIONS = {
    'document': {'.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.md', '.csv', '.json', '.xml', '.log', '.odt', '.ods', '.odp', '.rtf'},
    'zip': {'.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz', '.tgz'},
    'apk': {'.apk', '.apks', '.xapk'},
}

TEXT_EXTENSIONS = {
    '.txt', '.md', '.json', '.xml', '.log', '.csv', '.ini', '.conf', '.cfg',
    '.yaml', '.yml', '.html', '.htm', '.css', '.js', '.ts', '.py', '.java',
    '.kt', '.c', '.cpp', '.h', '.sh', '.bat', '.sql', '.properties', '.gradle'
}

LS_LINE_REGEX = re.compile(
    r'^([dlcbps-])([rwxstST-]{9})\+?\s+(\d+)\s+(\S+)\s+(\S+)\s+(\d+(?:\.\d+)?[KMGTP]?B?)\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}(?::\d{2})?)\s+(.+)$'
)

app = Flask(
    __name__,
    template_folder=os.path.join(RESOURCE_DIR, 'templates'),
    static_folder=os.path.join(RESOURCE_DIR, 'static')
)
app.config['JSON_AS_ASCII'] = False
app.config['SEND_FILE_MAX_AGE_DEFAULT'] = 0

# =================== 服务端列表与设备信息缓存 ===================
_CACHE_LOCK = threading.Lock()
_INDEX_CACHE = {}  # {device_id: {cache_key: {'data': ..., 'ts': float}}}
_DEVICE_INFO_TTL = 15.0  # 秒


def _disk_cache_path(device_id: str) -> str:
    safe_dev = sanitize_filename(device_id)
    dev_dir = os.path.join(STORAGE_DIR, safe_dev)
    ensure_directory(dev_dir)
    return os.path.join(dev_dir, '.index_cache.json')


def _load_device_cache(device_id: str) -> dict:
    if device_id in _INDEX_CACHE:
        return _INDEX_CACHE[device_id]
    path = _disk_cache_path(device_id)
    loaded = {}
    if os.path.exists(path):
        try:
            with open(path, 'r', encoding='utf-8') as f:
                loaded = json.load(f) or {}
        except Exception:
            loaded = {}
    _INDEX_CACHE[device_id] = loaded
    return loaded


def _save_device_cache(device_id: str, cache_dict: dict):
    path = _disk_cache_path(device_id)
    try:
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(cache_dict, f, ensure_ascii=False)
    except Exception as e:
        logger.debug(f"保存索引缓存失败: {e}")


def get_cached_entry(device_id: str, key: str, max_age: float = None):
    with _CACHE_LOCK:
        cache = _load_device_cache(device_id)
        entry = cache.get(key)
        if not entry:
            return None
        if max_age is not None and (time.time() - entry.get('ts', 0)) > max_age:
            return None
        return entry.get('data')


def set_cached_entry(device_id: str, key: str, data):
    with _CACHE_LOCK:
        cache = _load_device_cache(device_id)
        cache[key] = {'data': data, 'ts': time.time()}
        _save_device_cache(device_id, cache)


def invalidate_device_cache(device_id: str, prefixes=None):
    with _CACHE_LOCK:
        cache = _load_device_cache(device_id)
        if not prefixes:
            cache.clear()
        else:
            keys_to_del = [k for k in cache.keys() if any(k.startswith(p) for p in prefixes)]
            for k in keys_to_del:
                del cache[k]
        _save_device_cache(device_id, cache)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(name)s: %(message)s'
)
logger = logging.getLogger('AndroidFileManager')


def ensure_directory(path: str):
    os.makedirs(path, exist_ok=True)


def quote_posix(path: str) -> str:
    return shlex.quote(path)


def hash_key(text: str) -> str:
    return hashlib.sha1(text.encode('utf-8', errors='ignore')).hexdigest()[:16]


def sanitize_filename(name: str) -> str:
    return re.sub(r'[<>:"/\\|?*\x00-\x1f]', '_', name)


def validate_remote_path(remote_path: str) -> bool:
    if not remote_path or not remote_path.startswith('/'):
        return False
    normalized = remote_path.rstrip('/') or '/'
    if normalized in {'/', '/sdcard', '/storage', '/storage/emulated', '/storage/emulated/0', '/system', '/data'}:
        return False
    return True


def device_id_required(func):
    """装饰器：安全验证设备ID"""
    @wraps(func)
    def wrapper(*args, **kwargs):
        json_body = request.get_json(silent=True) or {}
        device_id = request.args.get('id') or json_body.get('id') or request.form.get('id')
        if not device_id:
            logger.warning("缺少设备ID参数")
            return jsonify({'error': 'Missing device ID'}), 400
        return func(*args, device_id=device_id, **kwargs)
    return wrapper


def handle_api_errors(func):
    """API错误处理装饰器"""
    @wraps(func)
    def wrapper(*args, **kwargs):
        try:
            return func(*args, **kwargs)
        except ValueError as e:
            logger.warning(f"参数错误: {e}")
            return jsonify({"error": str(e)}), 400
        except RuntimeError as e:
            logger.error(f"ADB命令执行失败: {e}")
            return jsonify({"error": "ADB命令执行失败", "details": str(e)}), 500
        except Exception as e:
            logger.exception(f"{func.__name__} 发生意外错误")
            return jsonify({"error": "服务器内部错误", "details": str(e)}), 500
    return wrapper


def run_adb_command(command, device_id=None, timeout=ADB_TIMEOUT, capture_output=True, check=True):
    """执行ADB命令"""
    base_cmd = ['adb']
    if device_id:
        base_cmd.extend(['-s', device_id])

    full_cmd = base_cmd + (command.split() if isinstance(command, str) else list(command))
    logger.info(f"执行ADB命令: {' '.join(full_cmd)}")

    try:
        return subprocess.run(
            full_cmd,
            capture_output=capture_output,
            text=True,
            timeout=timeout,
            check=check,
            encoding='utf-8',
            errors='ignore',
            **SUBPROCESS_KWARGS
        )
    except subprocess.CalledProcessError as e:
        err_detail = (e.stderr or e.stdout or str(e)).strip()
        logger.error(f"ADB命令执行失败: {err_detail}")
        raise RuntimeError(f"ADB命令失败: {err_detail}") from e
    except subprocess.TimeoutExpired as e:
        logger.error(f"ADB命令超时: {e}")
        raise RuntimeError("ADB命令超时") from e
    except FileNotFoundError as e:
        raise RuntimeError("未找到 adb 可执行文件，请确保已安装 Android Platform Tools") from e


def trigger_media_scan(device_id: str, remote_path: str):
    """通知安卓媒体库刷新"""
    try:
        uri = f"file://{remote_path}"
        run_adb_command(
            ['shell', f"am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d {quote_posix(uri)}"],
            device_id=device_id,
            timeout=10,
            check=False
        )
    except Exception as e:
        logger.debug(f"触发媒体扫描失败(可忽略): {e}")


def get_local_cache_path(device_id: str, category: str, remote_path: str, file_name: str) -> str:
    safe_device = sanitize_filename(device_id)
    safe_cat = sanitize_filename(category or 'files')
    safe_name = sanitize_filename(file_name)
    key = hash_key(remote_path)
    target_dir = os.path.join(STORAGE_DIR, safe_device, safe_cat, key)
    ensure_directory(target_dir)
    return os.path.join(target_dir, safe_name)


def get_thumb_cache_path(device_id: str, remote_path: str) -> str:
    ensure_directory(CACHE_DIR)
    key = hash_key(f"{device_id}:{remote_path}")
    return os.path.join(CACHE_DIR, f"{key}_thumb.jpg")


def invalidate_local_cache(device_id: str, remote_path: str):
    """删除或重命名时清理对应的本地缓存和缩略图"""
    try:
        thumb = get_thumb_cache_path(device_id, remote_path)
        if os.path.exists(thumb):
            os.remove(thumb)
        safe_device = sanitize_filename(device_id)
        key = hash_key(remote_path)
        device_dir = os.path.join(STORAGE_DIR, safe_device)
        if os.path.isdir(device_dir):
            for cat in os.listdir(device_dir):
                key_dir = os.path.join(device_dir, cat, key)
                if os.path.isdir(key_dir):
                    shutil.rmtree(key_dir, ignore_errors=True)
    except Exception as e:
        logger.debug(f"清理缓存失败: {e}")


def pull_file_from_device(device_id: str, remote_path: str, local_path: str):
    try:
        ensure_directory(os.path.dirname(local_path))
        result = run_adb_command(['pull', remote_path, local_path], device_id)
        logger.info(f"文件拉取成功: {remote_path} -> {local_path}")
        return True, result.stdout
    except Exception as e:
        error_msg = f"文件拉取失败: {e}"
        logger.error(error_msg)
        return False, error_msg


def download_or_get_local(device_id: str, category: str, file_path: str, file_name: str):
    local_file = get_local_cache_path(device_id, category, file_path, file_name)
    if not os.path.exists(local_file):
        success, message = pull_file_from_device(device_id, file_path, local_file)
        if not success or not os.path.exists(local_file):
            return None, message
    return local_file, ""


def generate_thumbnail(media_path: str, thumb_path: str) -> str:
    """使用FFmpeg生成缩略图"""
    ensure_directory(os.path.dirname(thumb_path))
    if os.path.exists(thumb_path) and os.path.getsize(thumb_path) > 0:
        return thumb_path

    try:
        subprocess.run([
            'ffmpeg', '-i', media_path,
            '-vf', 'scale=480:480:force_original_aspect_ratio=decrease',
            '-vframes', '1', '-q:v', '4', '-y', '-loglevel', 'error', thumb_path
        ], check=True, timeout=20, **SUBPROCESS_KWARGS)
        if os.path.exists(thumb_path) and os.path.getsize(thumb_path) > 0:
            return thumb_path
        return ""
    except Exception as e:
        logger.error(f"缩略图生成失败 ({media_path}): {e}")
        if os.path.exists(thumb_path):
            try:
                os.remove(thumb_path)
            except OSError:
                pass
        return ""


def parse_content_query_row(line: str, fields: list):
    """稳健解析 Android `content query` 输出行（兼容文件名中含逗号的情况）"""
    if not line.startswith('Row: '):
        return None
    # 移除 "Row: 123 " 前缀
    prefix_match = re.match(r'^Row:\s+\d+\s+(.*)$', line)
    if not prefix_match:
        return None
    body = prefix_match.group(1)

    # 使用已知字段边界切分: ", field="
    pattern = r'(?:^|,\s+)(' + '|'.join(re.escape(f) for f in fields) + r')='
    matches = list(re.finditer(pattern, body))
    if not matches:
        return None

    item = {}
    for idx, m in enumerate(matches):
        key = m.group(1)
        val_start = m.end()
        val_end = matches[idx + 1].start() if idx + 1 < len(matches) else len(body)
        val = body[val_start:val_end].strip()
        item[key] = val

    return item


def parse_adb_output(output: str, media_type: str = 'image'):
    """解析 content query 输出"""
    projection = MEDIA_PROJECTIONS.get(media_type, MEDIA_PROJECTIONS['file'])
    fields = projection.split(':')
    result = []

    for line in output.splitlines():
        item = parse_content_query_row(line.strip(), fields)
        if not item or not item.get('_data') or item['_data'] == 'NULL':
            continue

        # 过滤掉不存在显示名或路径异常的项
        data_path = item['_data']
        display_name = item.get('_display_name', '')
        if not display_name or display_name == 'NULL':
            display_name = data_path.rsplit('/', 1)[-1]
        item['_display_name'] = display_name

        # 规范化数值字段
        for int_key in ('_size', 'width', 'height', 'duration', 'date_added'):
            if int_key in item:
                try:
                    item[int_key] = int(item[int_key]) if item[int_key] not in ('', 'NULL', 'None') else 0
                except ValueError:
                    item[int_key] = 0

        if item.get('mime_type') in (None, '', 'NULL'):
            item['mime_type'] = mimetypes.guess_type(display_name)[0] or 'application/octet-stream'

        slash_idx = data_path.rfind('/')
        item['path'] = data_path[:slash_idx + 1] if slash_idx >= 0 else '/'
        result.append(item)

    # 按添加时间倒序
    result.sort(key=lambda x: x.get('date_added', 0), reverse=True)
    return result


def parse_ls_output(ls_text: str, dir_path: str):
    """解析 `ls -lh` 输出"""
    result = []
    dir_path = dir_path.rstrip('/') + '/'

    for raw_line in ls_text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith('total '):
            continue
        match = LS_LINE_REGEX.match(line)
        if not match:
            continue

        entry_type, permissions, links, owner, group, size_str, date_str, time_str, raw_name = match.groups()

        # 处理符号链接 "name -> target"
        name = raw_name
        is_symlink = (entry_type == 'l')
        if is_symlink and ' -> ' in raw_name:
            name = raw_name.split(' -> ', 1)[0]

        if name in ('.', '..'):
            continue

        # 解析大小
        size_match = re.search(r'[\d.]+', size_str)
        size_val = float(size_match.group(0)) if size_match else 0.0
        upper_s = size_str.upper()
        if 'G' in upper_s:
            size = int(size_val * 1024 ** 3)
        elif 'M' in upper_s:
            size = int(size_val * 1024 ** 2)
        elif 'K' in upper_s:
            size = int(size_val * 1024)
        else:
            size = int(size_val)

        # 解析时间
        try:
            fmt = "%Y-%m-%d %H:%M:%S" if time_str.count(':') == 2 else "%Y-%m-%d %H:%M"
            dt = datetime.strptime(f"{date_str} {time_str}", fmt)
            timestamp = int(dt.timestamp())
        except ValueError:
            timestamp = 0

        is_dir = (entry_type == 'd')
        mime_type = 'inode/directory' if is_dir else (mimetypes.guess_type(name)[0] or 'application/octet-stream')

        result.append({
            "_id": hash_key(dir_path + name),
            "_data": dir_path + name,
            "_display_name": name,
            "_size": size,
            "date_added": timestamp,
            "mime_type": mime_type,
            "permissions": entry_type + permissions,
            "is_dir": is_dir,
            "path": dir_path
        })

    # 文件夹优先，然后按名称排序
    result.sort(key=lambda x: (not x['is_dir'], x['_display_name'].lower()))
    return result


def fill_missing_sizes(device_id: str, items: list):
    """当 MediaStore 返回 _size=NULL/0 时，批量通过 stat 获取真实文件大小"""
    zero_items = [it for it in items if not it.get('_size') and it.get('_data')]
    if not zero_items:
        return items

    size_map = {}
    batch_size = 60
    for i in range(0, len(zero_items), batch_size):
        chunk = zero_items[i:i + batch_size]
        quoted = ' '.join(quote_posix(it['_data']) for it in chunk)
        try:
            res = run_adb_command(
                ['shell', f"stat -c '%s|%n' {quoted} 2>/dev/null || true"],
                device_id,
                timeout=15,
                check=False
            )
            for line in (res.stdout or '').splitlines():
                if '|' in line:
                    s_str, p_str = line.split('|', 1)
                    try:
                        size_map[p_str.strip()] = int(s_str.strip())
                    except ValueError:
                        pass
        except Exception:
            pass

    for it in zero_items:
        real_size = size_map.get(it['_data'])
        if real_size:
            it['_size'] = real_size
    return items


def get_media_list(device_id: str, media_type: str):
    if media_type not in MEDIA_URIS:
        raise ValueError(f"不支持的媒体类型: {media_type}")
    adb_command = [
        'shell', 'content', 'query',
        '--uri', MEDIA_URIS[media_type],
        '--projection', MEDIA_PROJECTIONS[media_type]
    ]
    result = run_adb_command(adb_command, device_id)
    return parse_adb_output(result.stdout, media_type)


def paginate_items(device_id: str, cache_key: str, all_items: list, is_file_manager: bool = False):
    """服务端过滤、排序、分页，并仅对当前页按需补全缺失的文件大小"""
    page_param = request.args.get('page')
    if page_param is None:
        # 兼容旧客户端：不传 page 参数时返回全量数组
        return jsonify(fill_missing_sizes(device_id, all_items))

    try:
        page = max(1, int(page_param))
    except ValueError:
        page = 1
    try:
        page_size = int(request.args.get('page_size', 36))
    except ValueError:
        page_size = 36
    if page_size <= 0:
        page_size = 36

    q = (request.args.get('q') or '').strip().lower()
    sort_field = request.args.get('sort', 'date')
    sort_desc = request.args.get('order', 'desc').lower() != 'asc'

    filtered = [
        it for it in all_items
        if not q or q in (it.get('_display_name') or '').lower()
    ]

    def sort_key(it):
        if sort_field == 'name':
            return (it.get('_display_name') or '').lower()
        if sort_field == 'size':
            return int(it.get('_size') or 0)
        return int(it.get('date_added') or 0)

    if is_file_manager:
        dirs = sorted([it for it in filtered if it.get('is_dir')], key=sort_key, reverse=sort_desc)
        files = sorted([it for it in filtered if not it.get('is_dir')], key=sort_key, reverse=sort_desc)
        ordered = dirs + files
    else:
        ordered = sorted(filtered, key=sort_key, reverse=sort_desc)

    total = len(ordered)
    total_pages = max(1, (total + page_size - 1) // page_size) if total > 0 else 1
    page = min(page, total_pages)
    start = (page - 1) * page_size
    page_items = ordered[start:start + page_size]

    # 仅对当前页按需 stat 补全 0 B 文件大小（36 条以内仅耗时 ~40ms），并回写缓存
    had_zero = any(not it.get('_size') and not it.get('is_dir') for it in page_items)
    if had_zero:
        fill_missing_sizes(device_id, page_items)
        set_cached_entry(device_id, cache_key, all_items)

    total_size = sum(int(it.get('_size') or 0) for it in ordered if not it.get('is_dir'))

    return jsonify({
        'items': page_items,
        'total': total,
        'total_size': total_size,
        'page': page,
        'page_size': page_size,
        'total_pages': total_pages
    })


# =================== 页面路由 ===================

@app.route('/')
def wait_connect():
    return render_template('device_connect.html')


@app.route('/index.html')
def home():
    return render_template('index.html')


# =================== 设备与系统 API ===================

def get_adb_devices():
    """获取已连接的ADB设备列表（含型号与状态）"""
    try:
        result = run_adb_command(['devices', '-l'], timeout=10)
        devices = []
        device_details = []
        for line in result.stdout.splitlines()[1:]:
            line = line.strip()
            if not line:
                continue
            parts = line.split()
            if len(parts) >= 2:
                serial = parts[0]
                state = parts[1]
                model_match = re.search(r'model:(\S+)', line)
                model = model_match.group(1).replace('_', ' ') if model_match else serial
                if state == 'device':
                    devices.append(serial)
                device_details.append({
                    'serial': serial,
                    'state': state,
                    'model': model
                })
        return {
            'connected': bool(devices),
            'devices': devices,
            'device_details': device_details
        }
    except Exception as e:
        logger.warning(f"获取ADB设备失败: {e}")
        return {'connected': False, 'devices': [], 'device_details': []}


@app.route('/api/get_device', methods=['GET'])
@handle_api_errors
def device_status():
    return jsonify(get_adb_devices())


def get_device_prop(device_id: str, prop: str, default: str = '') -> str:
    try:
        res = run_adb_command(['shell', 'getprop', prop], device_id, timeout=10)
        val = res.stdout.strip()
        return val if val else default
    except Exception:
        return default


def get_storage_info(device_id: str):
    """获取存储空间信息 (GB)"""
    for mount_point in ('/data', '/sdcard'):
        try:
            result = run_adb_command(['shell', 'df', '-k', mount_point], device_id, timeout=10)
            lines = [l.strip() for l in result.stdout.strip().splitlines() if l.strip()]
            if len(lines) < 2:
                continue
            parts = lines[-1].split()
            if len(parts) < 4:
                continue
            total_kb = int(parts[1])
            used_kb = int(parts[2])
            avail_kb = int(parts[3])
            total_gb = round(total_kb / (1024 * 1024), 2)
            used_gb = round(used_kb / (1024 * 1024), 2)
            avail_gb = round(avail_kb / (1024 * 1024), 2)
            return {"total": total_gb, "used": used_gb, "available": avail_gb}
        except Exception:
            continue
    return {"total": 0, "used": 0, "available": 0}


def get_battery_info(device_id: str):
    """获取电池电量与充电状态"""
    try:
        result = run_adb_command(['shell', 'dumpsys', 'battery'], device_id, timeout=10)
        out = result.stdout
        level_match = re.search(r'level:\s*(\d+)', out)
        status_match = re.search(r'status:\s*(\d+)', out)
        level = int(level_match.group(1)) if level_match else 0
        # Android BatteryManager: 2 = CHARGING, 5 = FULL
        charging = status_match is not None and int(status_match.group(1)) in (2, 5)
        return {'level': level, 'charging': charging}
    except Exception:
        return {'level': 0, 'charging': False}


@app.route('/api/device_info', methods=['POST'])
@device_id_required
@handle_api_errors
def get_device_info(device_id):
    force_refresh = request.args.get('refresh', '0') == '1'
    if not force_refresh:
        cached = get_cached_entry(device_id, 'device_info', max_age=_DEVICE_INFO_TTL)
        if cached is not None:
            return jsonify(cached)

    brand = get_device_prop(device_id, 'ro.product.brand', '')
    model = get_device_prop(device_id, 'ro.product.model', device_id)
    android_ver = get_device_prop(device_id, 'ro.build.version.release', '')
    display_name = model if (not brand or model.lower().startswith(brand.lower())) else f"{brand.capitalize()} {model}"

    storage_info = get_storage_info(device_id)
    battery_info = get_battery_info(device_id)

    payload = {
        'serial': device_id,
        'cover_img': f'/screenshot/{device_id}',
        'phone_name': display_name,
        'brand': brand,
        'model': model,
        'android_version': android_ver,
        'storage_total_size': storage_info['total'],
        'storage_use_size': storage_info['used'],
        'storage_avail_size': storage_info['available'],
        'battery_use': battery_info['level'],
        'battery_charging': battery_info['charging']
    }
    set_cached_entry(device_id, 'device_info', payload)
    return jsonify(payload)


@app.route('/screenshot/<device_id>')
@handle_api_errors
def get_screenshot(device_id):
    """获取设备实时截图"""
    result = subprocess.run(
        ['adb', '-s', device_id, 'exec-out', 'screencap', '-p'],
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=15,
        **SUBPROCESS_KWARGS
    )
    resp = Response(result.stdout, mimetype='image/png')
    resp.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
    return resp


@app.route('/api/storagedir', methods=['GET', 'POST'])
@handle_api_errors
def storage_dir_endpoint():
    global STORAGE_DIR
    if request.method == 'POST':
        data = request.get_json(silent=True) or {}
        new_dir = (data.get('storage_dir') or '').strip()
        if not new_dir:
            return jsonify({'error': '目录路径不能为空'}), 400
        try:
            ensure_directory(new_dir)
            STORAGE_DIR = os.path.abspath(new_dir)
            return jsonify({'storage_dir': STORAGE_DIR, 'message': '导出目录已更新'})
        except Exception as e:
            return jsonify({'error': f'无法创建或访问该目录: {e}'}), 400
    return jsonify({'storage_dir': STORAGE_DIR})


# =================== 文件浏览 API ===================

@app.route('/api/get_images', methods=['GET'])
@device_id_required
@handle_api_errors
def get_images(device_id):
    force_refresh = request.args.get('refresh', '0') == '1'
    cache_key = 'media:image'
    data = None if force_refresh else get_cached_entry(device_id, cache_key)
    if data is None:
        data = get_media_list(device_id, 'image')
        set_cached_entry(device_id, cache_key, data)
    return paginate_items(device_id, cache_key, data, is_file_manager=False)


@app.route('/api/get_videos', methods=['GET'])
@device_id_required
@handle_api_errors
def get_videos(device_id):
    force_refresh = request.args.get('refresh', '0') == '1'
    cache_key = 'media:video'
    data = None if force_refresh else get_cached_entry(device_id, cache_key)
    if data is None:
        data = get_media_list(device_id, 'video')
        set_cached_entry(device_id, cache_key, data)
    return paginate_items(device_id, cache_key, data, is_file_manager=False)


@app.route('/api/get_audios', methods=['GET'])
@device_id_required
@handle_api_errors
def get_audios(device_id):
    force_refresh = request.args.get('refresh', '0') == '1'
    cache_key = 'media:audio'
    data = None if force_refresh else get_cached_entry(device_id, cache_key)
    if data is None:
        data = get_media_list(device_id, 'audio')
        set_cached_entry(device_id, cache_key, data)
    return paginate_items(device_id, cache_key, data, is_file_manager=False)


@app.route('/api/get_documents', methods=['GET'])
@device_id_required
@handle_api_errors
def get_documents(device_id):
    document_type = request.args.get('document_type', 'document')
    if document_type not in DOCUMENT_EXTENSIONS:
        return jsonify({'error': 'Invalid document type'}), 400

    force_refresh = request.args.get('refresh', '0') == '1'
    cache_key = f'doc:{document_type}'
    data = None if force_refresh else get_cached_entry(device_id, cache_key)
    if data is None:
        allowed_exts = DOCUMENT_EXTENSIONS[document_type]
        adb_command = [
            'shell', 'content', 'query',
            '--uri', MEDIA_URIS['file'],
            '--projection', MEDIA_PROJECTIONS['file']
        ]
        result = run_adb_command(adb_command, device_id)
        all_files = parse_adb_output(result.stdout, media_type='file')
        data = [
            item for item in all_files
            if os.path.splitext(item['_display_name'])[1].lower() in allowed_exts
        ]
        set_cached_entry(device_id, cache_key, data)
    return paginate_items(device_id, cache_key, data, is_file_manager=False)


@app.route('/api/get_files', methods=['GET'])
@device_id_required
@handle_api_errors
def get_files(device_id):
    path = request.args.get('path', '/sdcard/').strip() or '/sdcard/'
    if not path.startswith('/'):
        path = '/' + path
    path = path.rstrip('/') + '/'

    force_refresh = request.args.get('refresh', '0') == '1'
    cache_key = f'files:{path}'
    files_data = None if force_refresh else get_cached_entry(device_id, cache_key)
    if files_data is None:
        adb_command = ['shell', f"ls -lh {quote_posix(path)}"]
        result = run_adb_command(adb_command, device_id)
        files_data = parse_ls_output(result.stdout, dir_path=path)
        set_cached_entry(device_id, cache_key, files_data)
    return paginate_items(device_id, cache_key, files_data, is_file_manager=True)


# =================== 文件操作 API ===================

@app.route('/api/mkdir', methods=['POST'])
@device_id_required
@handle_api_errors
def create_directory(device_id):
    data = request.get_json(silent=True) or {}
    parent_path = (data.get('path') or '/sdcard/').rstrip('/') + '/'
    folder_name = (data.get('name') or '').strip()

    if not folder_name or '/' in folder_name or folder_name in ('.', '..'):
        return jsonify({'error': '文件夹名称不合法'}), 400

    new_dir = parent_path + folder_name
    run_adb_command(['shell', f"mkdir -p {quote_posix(new_dir)}"], device_id)
    invalidate_device_cache(device_id, [f'files:{parent_path}'])
    return jsonify({'message': '文件夹创建成功', 'path': new_dir})


@app.route('/api/delete_file', methods=['GET', 'POST', 'DELETE'])
@device_id_required
@handle_api_errors
def delete_file_endpoint(device_id):
    json_body = request.get_json(silent=True) or {}
    target = request.args.get('data') or json_body.get('data')
    if not target:
        return jsonify({'error': 'Missing file path'}), 400
    if not validate_remote_path(target):
        return jsonify({'error': '禁止删除受保护的系统目录'}), 403

    logger.info(f"删除文件/目录: {target} (设备: {device_id})")
    run_adb_command(['shell', f"rm -rf {quote_posix(target)}"], device_id)
    invalidate_local_cache(device_id, target)
    invalidate_device_cache(device_id, ['media:', 'doc:', 'files:', 'device_info'])
    trigger_media_scan(device_id, target)
    return jsonify({'success': True, 'message': '删除成功'})


@app.route('/api/batch_delete', methods=['POST'])
@device_id_required
@handle_api_errors
def batch_delete_endpoint(device_id):
    data = request.get_json(silent=True) or {}
    paths = data.get('paths') or []
    if not isinstance(paths, list) or not paths:
        return jsonify({'error': '请选择要删除的文件'}), 400

    deleted = []
    failed = []
    for target in paths:
        if not validate_remote_path(target):
            failed.append({'path': target, 'error': '受保护路径'})
            continue
        try:
            run_adb_command(['shell', f"rm -rf {quote_posix(target)}"], device_id)
            invalidate_local_cache(device_id, target)
            trigger_media_scan(device_id, target)
            deleted.append(target)
        except Exception as e:
            failed.append({'path': target, 'error': str(e)})

    if deleted:
        invalidate_device_cache(device_id, ['media:', 'doc:', 'files:', 'device_info'])
    return jsonify({
        'success': len(failed) == 0,
        'deleted_count': len(deleted),
        'failed': failed
    })


@app.route('/api/rename_file', methods=['GET', 'POST'])
@device_id_required
@handle_api_errors
def rename_file_endpoint(device_id):
    json_body = request.get_json(silent=True) or {}
    old_path = request.args.get('old_path') or json_body.get('old_path')
    new_name = (request.args.get('new_name') or json_body.get('new_name') or '').strip()

    if not old_path or not new_name:
        return jsonify({'error': 'Missing old_path or new_name'}), 400
    if '/' in new_name or new_name in ('.', '..'):
        return jsonify({'error': '文件名不能包含斜杠或非法字符'}), 400
    if not validate_remote_path(old_path):
        return jsonify({'error': '无法重命名受保护的路径'}), 403

    dir_path = old_path.rstrip('/').rsplit('/', 1)[0]
    new_path = f"{dir_path}/{new_name}" if dir_path else f"/{new_name}"

    logger.info(f"重命名: {old_path} -> {new_path} (设备: {device_id})")
    run_adb_command(['shell', f"mv {quote_posix(old_path)} {quote_posix(new_path)}"], device_id)
    invalidate_local_cache(device_id, old_path)
    invalidate_device_cache(device_id, ['media:', 'doc:', 'files:'])
    trigger_media_scan(device_id, old_path)
    trigger_media_scan(device_id, new_path)
    return jsonify({'success': True, 'message': '重命名成功', 'new_path': new_path})


@app.route('/api/check_exists', methods=['POST'])
@device_id_required
@handle_api_errors
def check_exists(device_id):
    """批量检查设备上哪些路径已存在"""
    data = request.get_json(silent=True) or {}
    paths = data.get('paths') or []
    if not isinstance(paths, list) or not paths:
        return jsonify({'existing': []})

    existing = []
    # 分批在单次 adb shell 中检查，避免命令行过长
    batch_size = 80
    for i in range(0, len(paths), batch_size):
        chunk = [p for p in paths[i:i + batch_size] if isinstance(p, str) and p.startswith('/')]
        if not chunk:
            continue
        checks = ' ; '.join(f"[ -e {quote_posix(p)} ] && printf '%s\\n' {quote_posix(p)}" for p in chunk)
        res = run_adb_command(['shell', checks], device_id, timeout=30, check=False)
        for line in (res.stdout or '').splitlines():
            line = line.strip()
            if line:
                existing.append(line)

    return jsonify({'existing': existing})


@app.route('/api/upload', methods=['POST'])
@device_id_required
@handle_api_errors
def upload_file(device_id):
    category = request.args.get('category', 'other')
    target_dir = (request.args.get('target_dir') or request.form.get('target_dir') or '').strip()
    relative_path = (request.args.get('relative_path') or request.form.get('relative_path') or '').strip()
    skip_scan = request.args.get('skip_scan', '0') == '1'
    skip_existing = request.args.get('skip_existing', '1') == '1'

    if 'file' not in request.files:
        return jsonify({'error': 'No file part'}), 400

    file = request.files['file']
    if not file or file.filename == '':
        return jsonify({'error': 'No selected file'}), 400

    safe_name = os.path.basename(file.filename.replace('\\', '/'))
    # 规范化相对路径（支持文件夹上传），防止路径穿越
    rel_parts = [p for p in relative_path.replace('\\', '/').split('/') if p and p not in ('.', '..')]
    rel_subpath = '/'.join(rel_parts) if rel_parts else safe_name
    rel_subdir = '/'.join(rel_parts[:-1]) if len(rel_parts) > 1 else ''

    if target_dir and target_dir.startswith('/'):
        base_phone_dir = target_dir.rstrip('/') + '/'
    else:
        base_phone_dir = f"/sdcard/PC/{sanitize_filename(category)}/"

    phone_dir = f"{base_phone_dir}{rel_subdir}/" if rel_subdir else base_phone_dir
    phone_path = f"{base_phone_dir}{rel_subpath}"

    if skip_existing:
        chk = run_adb_command(['shell', f"[ -e {quote_posix(phone_path)} ] && echo EXISTS"], device_id, timeout=15, check=False)
        if 'EXISTS' in (chk.stdout or ''):
            return jsonify({
                'success': True,
                'skipped': True,
                'message': 'File already exists, skipped',
                'filename': safe_name,
                'phonedir': phone_dir,
                'phone_path': phone_path
            })

    temp_dir = os.path.join(UPLOADS_DIR, sanitize_filename(category))
    ensure_directory(temp_dir)
    local_path = os.path.join(temp_dir, f"{hash_key(rel_subpath)}_{sanitize_filename(safe_name)}")
    file.save(local_path)

    try:
        for attempt in range(2):
            try:
                run_adb_command(['shell', f"mkdir -p {quote_posix(phone_dir)}"], device_id)
                run_adb_command(['push', os.path.abspath(local_path), phone_path], device_id)
                break
            except RuntimeError as err:
                if attempt == 0 and ('5037' in str(err) or 'daemon' in str(err).lower()):
                    logger.warning('检测到 ADB daemon 异常，尝试重启后重试上传: %s', safe_name)
                    run_adb_command(['start-server'], timeout=15, check=False)
                    continue
                raise
        if not skip_scan:
            trigger_media_scan(device_id, phone_path)
        invalidate_device_cache(device_id, ['media:', 'doc:', 'files:', 'device_info'])
    finally:
        if os.path.exists(local_path):
            try:
                os.remove(local_path)
            except OSError:
                pass

    return jsonify({
        'success': True,
        'message': 'File uploaded successfully',
        'filename': safe_name,
        'phonedir': phone_dir,
        'phone_path': phone_path
    })


@app.route('/api/copy_move', methods=['POST'])
@device_id_required
@handle_api_errors
def copy_move_files(device_id):
    """在设备上复制或移动文件/文件夹"""
    data = request.get_json(silent=True) or {}
    paths = data.get('paths') or []
    target_dir = (data.get('target_dir') or '').strip()
    mode = data.get('mode', 'move')  # 'move' or 'copy'

    if not paths or not target_dir or not target_dir.startswith('/'):
        return jsonify({'error': 'Invalid paths or target_dir'}), 400
    if mode not in ('move', 'copy'):
        return jsonify({'error': 'Invalid mode'}), 400

    dest_dir = target_dir.rstrip('/') + '/'
    run_adb_command(['shell', f"mkdir -p {quote_posix(dest_dir)}"], device_id)

    succeeded = []
    failed = []
    for src in paths:
        if not validate_remote_path(src):
            failed.append({'path': src, 'error': '受保护路径'})
            continue
        name = src.rstrip('/').rsplit('/', 1)[-1]
        dest = dest_dir + name
        if src.rstrip('/') == dest.rstrip('/'):
            continue
        try:
            cmd = f"mv {quote_posix(src)} {quote_posix(dest)}" if mode == 'move' else f"cp -r {quote_posix(src)} {quote_posix(dest)}"
            run_adb_command(['shell', cmd], device_id)
            if mode == 'move':
                invalidate_local_cache(device_id, src)
                trigger_media_scan(device_id, src)
            trigger_media_scan(device_id, dest)
            succeeded.append(dest)
        except Exception as e:
            failed.append({'path': src, 'error': str(e)})

    if succeeded:
        invalidate_device_cache(device_id, ['media:', 'doc:', 'files:'])
    return jsonify({
        'success': len(failed) == 0,
        'count': len(succeeded),
        'failed': failed
    })


@app.route('/api/batch_zip', methods=['POST'])
@device_id_required
@handle_api_errors
def batch_zip_download(device_id):
    """将选中的多个文件打包为 ZIP 下载"""
    data = request.get_json(silent=True) or {}
    items = data.get('items') or []
    if not isinstance(items, list) or not items:
        return jsonify({'error': 'No files selected'}), 400

    tmp_zip = tempfile.NamedTemporaryFile(delete=False, suffix='.zip')
    tmp_zip_path = tmp_zip.name
    tmp_zip.close()

    try:
        used_names = set()
        with zipfile.ZipFile(tmp_zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
            for item in items:
                file_path = item.get('file_path')
                file_name = item.get('file_name') or (file_path.rsplit('/', 1)[-1] if file_path else '')
                category = item.get('category', 'files')
                if not file_path or not file_name:
                    continue
                local_file, _ = download_or_get_local(device_id, category, file_path, file_name)
                if local_file and os.path.isfile(local_file):
                    arcname = file_name
                    if arcname in used_names:
                        stem, ext = os.path.splitext(file_name)
                        idx = 2
                        while f"{stem}_{idx}{ext}" in used_names:
                            idx += 1
                        arcname = f"{stem}_{idx}{ext}"
                    used_names.add(arcname)
                    zf.write(local_file, arcname=arcname)

        resp = send_file(
            tmp_zip_path,
            mimetype='application/zip',
            as_attachment=True,
            download_name=f"AndroidFiles_{datetime.now().strftime('%Y%m%d_%H%M%S')}.zip"
        )
        @resp.call_on_close
        def _cleanup():
            try:
                if os.path.exists(tmp_zip_path):
                    os.remove(tmp_zip_path)
            except OSError:
                pass
        return resp
    except Exception:
        if os.path.exists(tmp_zip_path):
            try:
                os.remove(tmp_zip_path)
            except OSError:
                pass
        raise


# =================== 文件下载 / 预览 / 缩略图 API ===================

@app.route('/api/file', methods=['GET'])
@device_id_required
@handle_api_errors
def get_file(device_id):
    """下载或流式播放文件"""
    file_path = request.args.get('file_path')
    category = request.args.get('category', 'files')
    file_name = request.args.get('file_name')
    as_download = request.args.get('download', '1') == '1'

    if not all([file_path, file_name]):
        return jsonify({'error': 'Missing required parameters'}), 400

    local_file, error = download_or_get_local(device_id, category, file_path, file_name)
    if not local_file:
        return jsonify({'error': 'File transfer failed', 'details': error}), 500

    mime_type = mimetypes.guess_type(file_name)[0] or 'application/octet-stream'
    return send_file(
        local_file,
        mimetype=mime_type,
        as_attachment=as_download,
        download_name=file_name,
        conditional=True
    )


@app.route('/api/preview', methods=['GET'])
@device_id_required
@handle_api_errors
def preview_file(device_id):
    """内联预览文件（支持 Range 流式加载，适用于图片/视频/音频/PDF）"""
    file_path = request.args.get('file_path')
    category = request.args.get('category', 'files')
    file_name = request.args.get('file_name')

    if not all([file_path, file_name]):
        return jsonify({'error': 'Missing required parameters'}), 400

    local_file, error = download_or_get_local(device_id, category, file_path, file_name)
    if not local_file:
        return jsonify({'error': 'File transfer failed', 'details': error}), 500

    mime_type = mimetypes.guess_type(file_name)[0] or 'application/octet-stream'
    response = send_file(local_file, mimetype=mime_type, conditional=True)
    encoded_filename = urllib.parse.quote(file_name, safe='')
    response.headers['Content-Disposition'] = f"inline; filename=\"{encoded_filename}\"; filename*=UTF-8''{encoded_filename}"
    response.headers['Access-Control-Allow-Origin'] = '*'
    return response


@app.route('/api/text_preview', methods=['GET'])
@device_id_required
@handle_api_errors
def text_preview(device_id):
    """读取文本/代码类文件内容用于预览"""
    file_path = request.args.get('file_path')
    category = request.args.get('category', 'document')
    file_name = request.args.get('file_name')

    if not all([file_path, file_name]):
        return jsonify({'error': 'Missing required parameters'}), 400

    local_file, error = download_or_get_local(device_id, category, file_path, file_name)
    if not local_file:
        return jsonify({'error': 'File transfer failed', 'details': error}), 500

    file_size = os.path.getsize(local_file)
    truncated = file_size > MAX_TEXT_PREVIEW_BYTES
    with open(local_file, 'rb') as f:
        raw = f.read(MAX_TEXT_PREVIEW_BYTES)

    for enc in ('utf-8', 'gb18030', 'latin-1'):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    else:
        text = raw.decode('utf-8', errors='replace')

    return jsonify({
        'content': text,
        'truncated': truncated,
        'size': file_size
    })


@app.route('/api/thumbnail', methods=['GET'])
@device_id_required
@handle_api_errors
def get_thumbnail(device_id):
    """获取媒体文件缩略图"""
    file_path = request.args.get('file_path')
    category = request.args.get('category', 'images')
    file_name = request.args.get('file_name')

    if not all([file_path, file_name]):
        return jsonify({'error': 'Missing required parameters'}), 400

    thumb_path = get_thumb_cache_path(device_id, file_path)
    if os.path.exists(thumb_path) and os.path.getsize(thumb_path) > 0:
        response = make_response(send_file(thumb_path, mimetype='image/jpeg'))
        response.headers['Cache-Control'] = 'public, max-age=86400'
        return response

    local_file, error = download_or_get_local(device_id, category, file_path, file_name)
    if not local_file:
        return jsonify({'error': 'File transfer failed', 'details': error}), 500

    generated = generate_thumbnail(local_file, thumb_path)
    if not generated:
        # 如果是图片且 ffmpeg 失败，直接返回原图
        mime_type = mimetypes.guess_type(file_name)[0] or ''
        if mime_type.startswith('image/'):
            response = make_response(send_file(local_file, mimetype=mime_type))
            response.headers['Cache-Control'] = 'public, max-age=86400'
            return response
        return jsonify({'error': 'Thumbnail generation failed'}), 500

    response = make_response(send_file(generated, mimetype='image/jpeg'))
    response.headers['Cache-Control'] = 'public, max-age=86400'
    return response


def init_runtime(auto_install_tools: bool = True):
    """初始化运行时目录与依赖工具"""
    ensure_directory(STORAGE_DIR)
    ensure_directory(CACHE_DIR)
    ensure_directory(UPLOADS_DIR)
    if auto_install_tools:
        for tool, installer in [('adb', install_adb), ('ffmpeg', install_ffmpeg)]:
            success, info = verify_installation(tool)
            logger.info(f"{tool} 验证结果: {success}, 信息: {info}")
            if not success:
                success, message = installer()
                logger.info(f"{tool} 安装结果: {success}, 信息: {message}")


if __name__ == '__main__':
    init_runtime(auto_install_tools=True)
    logger.info("Android File Manager 启动于 http://0.0.0.0:5001 (存储目录: %s)", STORAGE_DIR)
    app.run(debug=False, host='0.0.0.0', port=5001, threaded=True)
