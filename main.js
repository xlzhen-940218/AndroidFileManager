// main.js - Android File Manager (Node.js Express Backend)
const express = require('express');
const fileUpload = require('express-fileupload');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const morgan = require('morgan');
const winston = require('winston');
const mime = require('mime-types');
const bodyParser = require('body-parser');
const { verifyInstallation, installFfmpeg, installAdb } = require('./install_tools.js');

const app = express();
const PORT = 5001;

const BASE_DIR = __dirname;
let STORAGE_DIR = path.join(BASE_DIR, 'storage');
const CACHE_DIR = path.join(BASE_DIR, '.cache_thumbnail');
const UPLOADS_DIR = path.join(BASE_DIR, 'uploads');
const ADB_TIMEOUT = 3000000; // 3000s
const MAX_TEXT_PREVIEW_BYTES = 512 * 1024;

const MEDIA_URIS = {
  image: 'content://media/external/images/media',
  video: 'content://media/external/video/media',
  audio: 'content://media/external/audio/media',
  file: 'content://media/external/file',
};

const MEDIA_PROJECTIONS = {
  image: '_id:_data:mime_type:_size:_display_name:width:height:date_added',
  video: '_id:_data:mime_type:_size:_display_name:width:height:duration:date_added',
  audio: '_id:_data:mime_type:_size:_display_name:duration:date_added',
  file: '_id:_data:mime_type:_size:_display_name:date_added',
};

const DOCUMENT_EXTENSIONS = {
  document: new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.md', '.csv', '.json', '.xml', '.log', '.odt', '.ods', '.odp', '.rtf']),
  zip: new Set(['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz', '.tgz']),
  apk: new Set(['.apk', '.apks', '.xapk']),
};

const PROTECTED_PATHS = new Set(['/', '/sdcard', '/storage', '/storage/emulated', '/storage/emulated/0', '/system', '/data']);

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.printf(({ timestamp, level, message }) => `${timestamp} [${level.toUpperCase()}]: ${message}`)
  ),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'app.log' })
  ]
});

app.use('/static', express.static(path.join(__dirname, 'static')));
app.use(fileUpload({ defCharset: 'utf8', defParamCharset: 'utf8' }));
app.use(morgan('combined', { stream: { write: (msg) => logger.info(msg.trim()) } }));
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// 重写 Flask Jinja 模板语法
app.use((req, res, next) => {
  if (req.path.endsWith('.html') || req.path === '/') {
    const filePath = path.join(__dirname, 'templates', req.path === '/' ? 'device_connect.html' : req.path);
    fs.readFile(filePath, 'utf8', (err, data) => {
      if (err) {
        if (err.code === 'ENOENT') return res.status(404).send('File not found');
        return next(err);
      }
      const html = data.replace(
        /{{\s*url_for\('static',\s*filename=('|")([^'"]+)('|")\s*\)\s*}}/g,
        '/static/$2'
      );
      res.send(html);
    });
  } else {
    next();
  }
});

const ensureDirectory = (dirPath) => {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
};

const quotePosix = (str) => `'${String(str).replace(/'/g, `'\\''`)}'`;

const hashKey = (str) => crypto.createHash('sha1').update(String(str)).digest('hex').slice(0, 16);

const sanitizeFilename = (name) => String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');

const validateRemotePath = (remotePath) => {
  if (!remotePath || !remotePath.startsWith('/')) return false;
  const normalized = remotePath.replace(/\/+$/, '') || '/';
  return !PROTECTED_PATHS.has(normalized);
};

const deviceIdRequired = (req, res, next) => {
  const deviceId = req.query.id || (req.body && req.body.id);
  if (!deviceId) {
    logger.warn('缺少设备ID参数');
    return res.status(400).json({ error: 'Missing device ID' });
  }
  req.deviceId = deviceId;
  next();
};

const runAdbCommand = (command, deviceId = null, timeout = ADB_TIMEOUT) => {
  return new Promise((resolve, reject) => {
    const args = [];
    if (deviceId) args.push('-s', deviceId);
    args.push(...(Array.isArray(command) ? command : command.split(' ')));

    logger.info(`执行ADB命令: adb ${args.join(' ')}`);
    const child = spawn('adb', args);

    let stdout = '';
    let stderr = '';
    let finished = false;

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        child.kill();
        reject(new Error('ADB命令超时'));
      }
    }, timeout);

    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });

    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        const err = new Error(`ADB命令失败: ${(stderr || stdout || '未知错误').trim()}`);
        err.stdout = stdout;
        err.stderr = stderr;
        reject(err);
      }
    });

    child.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      reject(err);
    });
  });
};

const triggerMediaScan = async (deviceId, remotePath) => {
  try {
    const uri = `file://${remotePath}`;
    await runAdbCommand(
      ['shell', `am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d ${quotePosix(uri)}`],
      deviceId,
      10000
    );
  } catch (_) {}
};

const getLocalCachePath = (deviceId, category, remotePath, fileName) => {
  const targetDir = path.join(STORAGE_DIR, sanitizeFilename(deviceId), sanitizeFilename(category || 'files'), hashKey(remotePath));
  ensureDirectory(targetDir);
  return path.join(targetDir, sanitizeFilename(fileName));
};

const getThumbCachePath = (deviceId, remotePath) => {
  ensureDirectory(CACHE_DIR);
  return path.join(CACHE_DIR, `${hashKey(`${deviceId}:${remotePath}`)}_thumb.jpg`);
};

const invalidateLocalCache = (deviceId, remotePath) => {
  try {
    const thumb = getThumbCachePath(deviceId, remotePath);
    if (fs.existsSync(thumb)) fs.unlinkSync(thumb);
    const key = hashKey(remotePath);
    const deviceDir = path.join(STORAGE_DIR, sanitizeFilename(deviceId));
    if (fs.existsSync(deviceDir)) {
      for (const cat of fs.readdirSync(deviceDir)) {
        const keyDir = path.join(deviceDir, cat, key);
        if (fs.existsSync(keyDir)) {
          fs.rmSync(keyDir, { recursive: true, force: true });
        }
      }
    }
  } catch (_) {}
};

const pullFileFromDevice = async (deviceId, remotePath, localPath) => {
  try {
    ensureDirectory(path.dirname(localPath));
    const { stdout } = await runAdbCommand(['pull', remotePath, localPath], deviceId);
    return { success: true, message: stdout };
  } catch (error) {
    logger.error(`文件拉取失败: ${error.message}`);
    return { success: false, message: error.message };
  }
};

const downloadOrGetLocal = async (deviceId, category, filePath, fileName) => {
  const localFile = getLocalCachePath(deviceId, category, filePath, fileName);
  if (!fs.existsSync(localFile)) {
    const { success, message } = await pullFileFromDevice(deviceId, filePath, localFile);
    if (!success || !fs.existsSync(localFile)) {
      return { localFile: null, error: message };
    }
  }
  return { localFile, error: '' };
};

const generateThumbnail = (mediaPath, thumbPath) => {
  return new Promise((resolve) => {
    try {
      ensureDirectory(path.dirname(thumbPath));
      if (fs.existsSync(thumbPath) && fs.statSync(thumbPath).size > 0) {
        return resolve(thumbPath);
      }
      if (!fs.existsSync(mediaPath)) return resolve('');

      const child = spawn('ffmpeg', [
        '-i', mediaPath,
        '-vf', 'scale=480:480:force_original_aspect_ratio=decrease',
        '-vframes', '1', '-q:v', '4', '-y', '-loglevel', 'error',
        thumbPath
      ]);

      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          child.kill();
          resolve('');
        }
      }, 20000);

      child.on('close', (code) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (code === 0 && fs.existsSync(thumbPath) && fs.statSync(thumbPath).size > 0) {
          resolve(thumbPath);
        } else {
          if (fs.existsSync(thumbPath)) try { fs.unlinkSync(thumbPath); } catch (_) {}
          resolve('');
        }
      });

      child.on('error', () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve('');
      });
    } catch (_) {
      resolve('');
    }
  });
};

const parseContentQueryRow = (line, fields) => {
  const prefixMatch = line.match(/^Row:\s+\d+\s+(.*)$/);
  if (!prefixMatch) return null;
  const body = prefixMatch[1];

  const escaped = fields.map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(`(?:^|,\\s+)(${escaped})=`, 'g');
  const matches = [];
  let m;
  while ((m = re.exec(body)) !== null) {
    matches.push({ key: m[1], valStart: m.index + m[0].length, matchStart: m.index });
  }
  if (!matches.length) return null;

  const item = {};
  for (let i = 0; i < matches.length; i++) {
    const end = i + 1 < matches.length ? matches[i + 1].matchStart : body.length;
    item[matches[i].key] = body.slice(matches[i].valStart, end).trim();
  }
  return item;
};

const parseAdbOutput = (output, mediaType = 'image') => {
  const projection = MEDIA_PROJECTIONS[mediaType] || MEDIA_PROJECTIONS.file;
  const fields = projection.split(':');
  const result = [];

  for (const rawLine of output.split('\n')) {
    const item = parseContentQueryRow(rawLine.trim(), fields);
    if (!item || !item._data || item._data === 'NULL') continue;

    if (!item._display_name || item._display_name === 'NULL') {
      item._display_name = path.posix.basename(item._data);
    }

    for (const key of ['_size', 'width', 'height', 'duration', 'date_added']) {
      if (key in item) {
        const parsed = parseInt(item[key], 10);
        item[key] = Number.isNaN(parsed) ? 0 : parsed;
      }
    }

    if (!item.mime_type || item.mime_type === 'NULL') {
      item.mime_type = mime.lookup(item._display_name) || 'application/octet-stream';
    }

    const slashIdx = item._data.lastIndexOf('/');
    item.path = slashIdx >= 0 ? item._data.slice(0, slashIdx + 1) : '/';
    result.push(item);
  }

  result.sort((a, b) => (b.date_added || 0) - (a.date_added || 0));
  return result;
};

const parseLsOutput = (lsText, dirPath) => {
  const result = [];
  const normalizedDir = dirPath.endsWith('/') ? dirPath : `${dirPath}/`;
  const regex = /^([dlcbps-])([rwxstST-]{9})\+?\s+(\d+)\s+(\S+)\s+(\S+)\s+(\d+(?:\.\d+)?[KMGTP]?B?)\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}(?::\d{2})?)\s+(.+)$/;

  for (const rawLine of lsText.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('total ')) continue;
    const match = line.match(regex);
    if (!match) continue;

    const [, entryType, permissions, , , , sizeStr, dateStr, timeStr, rawName] = match;
    let name = rawName;
    if (entryType === 'l' && rawName.includes(' -> ')) {
      name = rawName.split(' -> ')[0];
    }
    if (name === '.' || name === '..') continue;

    const numMatch = sizeStr.match(/[\d.]+/);
    let size = numMatch ? parseFloat(numMatch[0]) : 0;
    const upper = sizeStr.toUpperCase();
    if (upper.includes('G')) size *= 1024 ** 3;
    else if (upper.includes('M')) size *= 1024 ** 2;
    else if (upper.includes('K')) size *= 1024;

    let timestamp = 0;
    try {
      const timeFull = timeStr.split(':').length === 2 ? `${timeStr}:00` : timeStr;
      const dt = new Date(`${dateStr}T${timeFull}`);
      if (!Number.isNaN(dt.getTime())) timestamp = Math.floor(dt.getTime() / 1000);
    } catch (_) {}

    const isDir = entryType === 'd';
    const mimeType = isDir ? 'inode/directory' : (mime.lookup(name) || 'application/octet-stream');

    result.push({
      _id: hashKey(normalizedDir + name),
      _data: normalizedDir + name,
      _display_name: name,
      _size: Math.round(size),
      date_added: timestamp,
      mime_type: mimeType,
      permissions: entryType + permissions,
      is_dir: isDir,
      path: normalizedDir
    });
  }

  result.sort((a, b) => {
    if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1;
    return a._display_name.toLowerCase().localeCompare(b._display_name.toLowerCase());
  });
  return result;
};

const fillMissingSizes = async (deviceId, items) => {
  const zeroItems = items.filter((it) => !it._size && it._data);
  if (!zeroItems.length) return items;

  const sizeMap = {};
  const batchSize = 60;
  for (let i = 0; i < zeroItems.length; i += batchSize) {
    const chunk = zeroItems.slice(i, i + batchSize);
    const quoted = chunk.map((it) => quotePosix(it._data)).join(' ');
    try {
      const { stdout } = await runAdbCommand(['shell', `stat -c '%s|%n' ${quoted} 2>/dev/null || true`], deviceId, 15000);
      for (const line of stdout.split('\n')) {
        const idx = line.indexOf('|');
        if (idx > 0) {
          const sz = parseInt(line.slice(0, idx).trim(), 10);
          const p = line.slice(idx + 1).trim();
          if (!Number.isNaN(sz) && p) sizeMap[p] = sz;
        }
      }
    } catch (_) {}
  }

  for (const it of zeroItems) {
    if (sizeMap[it._data]) it._size = sizeMap[it._data];
  }
  return items;
};

const getMediaList = async (deviceId, mediaType) => {
  const uri = MEDIA_URIS[mediaType];
  const projection = MEDIA_PROJECTIONS[mediaType];
  if (!uri || !projection) throw new Error(`不支持的媒体类型: ${mediaType}`);
  const { stdout } = await runAdbCommand(['shell', 'content', 'query', '--uri', uri, '--projection', projection], deviceId);
  return parseAdbOutput(stdout, mediaType);
};

const paginateItems = async (req, res, cacheKey, allItems, isFileManager = false) => {
  if (req.query.page === undefined) {
    return res.json(await fillMissingSizes(req.deviceId, allItems));
  }

  let page = Math.max(1, parseInt(req.query.page, 10) || 1);
  let pageSize = parseInt(req.query.page_size, 10) || 36;
  if (pageSize <= 0) pageSize = 36;

  const q = (req.query.q || '').trim().toLowerCase();
  const sortField = req.query.sort || 'date';
  const sortDesc = (req.query.order || 'desc').toLowerCase() !== 'asc';

  const filtered = q
    ? allItems.filter((it) => (it._display_name || '').toLowerCase().includes(q))
    : [...allItems];

  const dir = sortDesc ? -1 : 1;
  filtered.sort((a, b) => {
    if (isFileManager && Boolean(a.is_dir) !== Boolean(b.is_dir)) {
      return a.is_dir ? -1 : 1;
    }
    if (sortField === 'name') {
      return (a._display_name || '').localeCompare(b._display_name || '', undefined, { numeric: true }) * dir;
    }
    if (sortField === 'size') {
      return ((a._size || 0) - (b._size || 0)) * dir;
    }
    return ((a.date_added || 0) - (b.date_added || 0)) * dir;
  });

  const total = filtered.length;
  const totalPages = total > 0 ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  if (page > totalPages) page = totalPages;
  const start = (page - 1) * pageSize;
  const pageItems = filtered.slice(start, start + pageSize);

  const hadZero = pageItems.some((it) => !it._size && !it.is_dir);
  if (hadZero) {
    await fillMissingSizes(req.deviceId, pageItems);
    setCachedEntry(req.deviceId, cacheKey, allItems);
  }

  const totalSize = filtered.reduce((acc, it) => acc + (it.is_dir ? 0 : (it._size || 0)), 0);
  return res.json({
    items: pageItems,
    total,
    total_size: totalSize,
    page,
    page_size: pageSize,
    total_pages: totalPages
  });
};

// =================== 设备与系统 API ===================

const getAdbDevices = async () => {
  try {
    const { stdout } = await runAdbCommand(['devices', '-l'], null, 10000);
    const lines = stdout.trim().split('\n').slice(1);
    const devices = [];
    const device_details = [];

    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      const parts = line.split(/\s+/);
      if (parts.length >= 2) {
        const serial = parts[0];
        const state = parts[1];
        const modelMatch = line.match(/model:(\S+)/);
        const model = modelMatch ? modelMatch[1].replace(/_/g, ' ') : serial;
        if (state === 'device') devices.push(serial);
        device_details.push({ serial, state, model });
      }
    }
    return { connected: devices.length > 0, devices, device_details };
  } catch (_) {
    return { connected: false, devices: [], device_details: [] };
  }
};

app.get('/api/get_device', async (req, res) => {
  res.json(await getAdbDevices());
});

const getDeviceProp = async (deviceId, prop, fallback = '') => {
  try {
    const { stdout } = await runAdbCommand(['shell', 'getprop', prop], deviceId, 10000);
    return stdout.trim() || fallback;
  } catch (_) {
    return fallback;
  }
};

const getStorageInfo = async (deviceId) => {
  for (const mountPoint of ['/data', '/sdcard']) {
    try {
      const { stdout } = await runAdbCommand(['shell', 'df', '-k', mountPoint], deviceId, 10000);
      const lines = stdout.trim().split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length < 2) continue;
      const parts = lines[lines.length - 1].split(/\s+/);
      if (parts.length < 4) continue;
      const totalKb = parseInt(parts[1], 10);
      const usedKb = parseInt(parts[2], 10);
      const availKb = parseInt(parts[3], 10);
      return {
        total: Math.round((totalKb / (1024 * 1024)) * 100) / 100,
        used: Math.round((usedKb / (1024 * 1024)) * 100) / 100,
        available: Math.round((availKb / (1024 * 1024)) * 100) / 100
      };
    } catch (_) {}
  }
  return { total: 0, used: 0, available: 0 };
};

const getBatteryInfo = async (deviceId) => {
  try {
    const { stdout } = await runAdbCommand(['shell', 'dumpsys', 'battery'], deviceId, 10000);
    const levelMatch = stdout.match(/level:\s*(\d+)/);
    const statusMatch = stdout.match(/status:\s*(\d+)/);
    const level = levelMatch ? parseInt(levelMatch[1], 10) : 0;
    const status = statusMatch ? parseInt(statusMatch[1], 10) : 0;
    return { level, charging: status === 2 || status === 5 };
  } catch (_) {
    return { level: 0, charging: false };
  }
};

// =================== 服务端列表与设备信息缓存 ===================
const INDEX_CACHE = new Map();
const DEVICE_INFO_TTL_MS = 15000;

const getDiskCachePath = (deviceId) => {
  const devDir = path.join(STORAGE_DIR, sanitizeFilename(deviceId));
  ensureDirectory(devDir);
  return path.join(devDir, '.index_cache.json');
};

const loadDeviceCache = (deviceId) => {
  if (INDEX_CACHE.has(deviceId)) return INDEX_CACHE.get(deviceId);
  let loaded = {};
  const cacheFile = getDiskCachePath(deviceId);
  if (fs.existsSync(cacheFile)) {
    try {
      loaded = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) || {};
    } catch (_) {
      loaded = {};
    }
  }
  INDEX_CACHE.set(deviceId, loaded);
  return loaded;
};

const saveDeviceCache = (deviceId, cacheObj) => {
  try {
    fs.writeFileSync(getDiskCachePath(deviceId), JSON.stringify(cacheObj), 'utf8');
  } catch (_) {}
};

const getCachedEntry = (deviceId, key, maxAgeMs = null) => {
  const cache = loadDeviceCache(deviceId);
  const entry = cache[key];
  if (!entry) return null;
  if (maxAgeMs !== null && (Date.now() - (entry.ts || 0)) > maxAgeMs) return null;
  return entry.data;
};

const setCachedEntry = (deviceId, key, data) => {
  const cache = loadDeviceCache(deviceId);
  cache[key] = { data, ts: Date.now() };
  saveDeviceCache(deviceId, cache);
};

const invalidateDeviceCache = (deviceId, prefixes = null) => {
  const cache = loadDeviceCache(deviceId);
  if (!prefixes || !prefixes.length) {
    Object.keys(cache).forEach((k) => delete cache[k]);
  } else {
    Object.keys(cache).forEach((k) => {
      if (prefixes.some((p) => k.startsWith(p))) delete cache[k];
    });
  }
  saveDeviceCache(deviceId, cache);
};

app.post('/api/device_info', deviceIdRequired, async (req, res) => {
  try {
    const { deviceId } = req;
    const forceRefresh = req.query.refresh === '1';
    if (!forceRefresh) {
      const cached = getCachedEntry(deviceId, 'device_info', DEVICE_INFO_TTL_MS);
      if (cached) return res.json(cached);
    }

    const [brand, model, androidVer, storageInfo, batteryInfo] = await Promise.all([
      getDeviceProp(deviceId, 'ro.product.brand', ''),
      getDeviceProp(deviceId, 'ro.product.model', deviceId),
      getDeviceProp(deviceId, 'ro.build.version.release', ''),
      getStorageInfo(deviceId),
      getBatteryInfo(deviceId)
    ]);

    const displayName = (!brand || model.toLowerCase().startsWith(brand.toLowerCase()))
      ? model
      : `${brand.charAt(0).toUpperCase() + brand.slice(1)} ${model}`;

    const payload = {
      serial: deviceId,
      cover_img: `/screenshot/${deviceId}`,
      phone_name: displayName,
      brand,
      model,
      android_version: androidVer,
      storage_total_size: storageInfo.total,
      storage_use_size: storageInfo.used,
      storage_avail_size: storageInfo.available,
      battery_use: batteryInfo.level,
      battery_charging: batteryInfo.charging
    };
    setCachedEntry(deviceId, 'device_info', payload);
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/screenshot/:deviceId', (req, res) => {
  const { deviceId } = req.params;
  const child = spawn('adb', ['-s', deviceId, 'exec-out', 'screencap', '-p']);
  res.set({
    'Content-Type': 'image/png',
    'Cache-Control': 'no-cache, no-store, must-revalidate'
  });
  child.stdout.pipe(res);

  const timer = setTimeout(() => {
    if (!res.headersSent) {
      child.kill();
      res.status(504).send('ADB command timed out');
    }
  }, 15000);

  child.on('close', () => clearTimeout(timer));
  child.on('error', (err) => {
    clearTimeout(timer);
    if (!res.headersSent) res.status(500).send(`ADB Error: ${err.message}`);
  });
});

app.get('/api/storagedir', (req, res) => {
  res.json({ storage_dir: STORAGE_DIR });
});

app.post('/api/storagedir', (req, res) => {
  const newDir = ((req.body && req.body.storage_dir) || '').trim();
  if (!newDir) return res.status(400).json({ error: '目录路径不能为空' });
  try {
    ensureDirectory(newDir);
    STORAGE_DIR = path.resolve(newDir);
    res.json({ storage_dir: STORAGE_DIR, message: '导出目录已更新' });
  } catch (err) {
    res.status(400).json({ error: `无法创建或访问该目录: ${err.message}` });
  }
});

// =================== 文件浏览 API ===================

app.get('/api/get_images', deviceIdRequired, async (req, res) => {
  try {
    const cacheKey = 'media:image';
    let data = req.query.refresh === '1' ? null : getCachedEntry(req.deviceId, cacheKey);
    if (!data) {
      data = await getMediaList(req.deviceId, 'image');
      setCachedEntry(req.deviceId, cacheKey, data);
    }
    return await paginateItems(req, res, cacheKey, data, false);
  } catch (err) {
    res.status(500).json({ error: 'ADB命令执行失败', details: err.message });
  }
});

app.get('/api/get_videos', deviceIdRequired, async (req, res) => {
  try {
    const cacheKey = 'media:video';
    let data = req.query.refresh === '1' ? null : getCachedEntry(req.deviceId, cacheKey);
    if (!data) {
      data = await getMediaList(req.deviceId, 'video');
      setCachedEntry(req.deviceId, cacheKey, data);
    }
    return await paginateItems(req, res, cacheKey, data, false);
  } catch (err) {
    res.status(500).json({ error: 'ADB命令执行失败', details: err.message });
  }
});

app.get('/api/get_audios', deviceIdRequired, async (req, res) => {
  try {
    const cacheKey = 'media:audio';
    let data = req.query.refresh === '1' ? null : getCachedEntry(req.deviceId, cacheKey);
    if (!data) {
      data = await getMediaList(req.deviceId, 'audio');
      setCachedEntry(req.deviceId, cacheKey, data);
    }
    return await paginateItems(req, res, cacheKey, data, false);
  } catch (err) {
    res.status(500).json({ error: 'ADB命令执行失败', details: err.message });
  }
});

app.get('/api/get_documents', deviceIdRequired, async (req, res) => {
  const docType = req.query.document_type || 'document';
  const allowedExts = DOCUMENT_EXTENSIONS[docType];
  if (!allowedExts) return res.status(400).json({ error: 'Invalid document type' });

  const cacheKey = `doc:${docType}`;
  try {
    let data = req.query.refresh === '1' ? null : getCachedEntry(req.deviceId, cacheKey);
    if (!data) {
      const { stdout } = await runAdbCommand(
        ['shell', 'content', 'query', '--uri', MEDIA_URIS.file, '--projection', MEDIA_PROJECTIONS.file],
        req.deviceId
      );
      const allFiles = parseAdbOutput(stdout, 'file');
      data = allFiles.filter((item) => allowedExts.has(path.extname(item._display_name).toLowerCase()));
      setCachedEntry(req.deviceId, cacheKey, data);
    }
    return await paginateItems(req, res, cacheKey, data, false);
  } catch (err) {
    res.status(500).json({ error: 'ADB命令执行失败', details: err.message });
  }
});

app.get('/api/get_files', deviceIdRequired, async (req, res) => {
  let pathParam = (req.query.path || '/sdcard/').trim() || '/sdcard/';
  if (!pathParam.startsWith('/')) pathParam = '/' + pathParam;
  if (!pathParam.endsWith('/')) pathParam += '/';

  const cacheKey = `files:${pathParam}`;
  try {
    let data = req.query.refresh === '1' ? null : getCachedEntry(req.deviceId, cacheKey);
    if (!data) {
      const { stdout } = await runAdbCommand(['shell', `ls -lh ${quotePosix(pathParam)}`], req.deviceId);
      data = parseLsOutput(stdout, pathParam);
      setCachedEntry(req.deviceId, cacheKey, data);
    }
    return await paginateItems(req, res, cacheKey, data, true);
  } catch (err) {
    res.status(500).json({ error: 'ADB命令执行失败', details: err.message });
  }
});

// =================== 文件操作 API ===================

app.post('/api/mkdir', deviceIdRequired, async (req, res) => {
  const parentPath = ((req.body && req.body.path) || '/sdcard/').replace(/\/+$/, '') + '/';
  const folderName = ((req.body && req.body.name) || '').trim();
  if (!folderName || folderName.includes('/') || folderName === '.' || folderName === '..') {
    return res.status(400).json({ error: '文件夹名称不合法' });
  }
  const newDir = parentPath + folderName;
  try {
    await runAdbCommand(['shell', `mkdir -p ${quotePosix(newDir)}`], req.deviceId);
    invalidateDeviceCache(req.deviceId, [`files:${parentPath}`]);
    res.json({ message: '文件夹创建成功', path: newDir });
  } catch (err) {
    res.status(500).json({ error: '创建文件夹失败', details: err.message });
  }
});

const handleDelete = async (req, res) => {
  const target = req.query.data || (req.body && req.body.data);
  if (!target) return res.status(400).json({ error: 'Missing file path' });
  if (!validateRemotePath(target)) return res.status(403).json({ error: '禁止删除受保护的系统目录' });

  try {
    await runAdbCommand(['shell', `rm -rf ${quotePosix(target)}`], req.deviceId);
    invalidateLocalCache(req.deviceId, target);
    invalidateDeviceCache(req.deviceId, ['media:', 'doc:', 'files:', 'device_info']);
    await triggerMediaScan(req.deviceId, target);
    res.json({ success: true, message: '删除成功' });
  } catch (err) {
    res.status(500).json({ error: 'ADB命令执行失败', details: err.message });
  }
};

app.get('/api/delete_file', deviceIdRequired, handleDelete);
app.post('/api/delete_file', deviceIdRequired, handleDelete);
app.delete('/api/delete_file', deviceIdRequired, handleDelete);

app.post('/api/batch_delete', deviceIdRequired, async (req, res) => {
  const paths = (req.body && req.body.paths) || [];
  if (!Array.isArray(paths) || !paths.length) {
    return res.status(400).json({ error: '请选择要删除的文件' });
  }

  let deletedCount = 0;
  const failed = [];
  for (const target of paths) {
    if (!validateRemotePath(target)) {
      failed.push({ path: target, error: '受保护路径' });
      continue;
    }
    try {
      await runAdbCommand(['shell', `rm -rf ${quotePosix(target)}`], req.deviceId);
      invalidateLocalCache(req.deviceId, target);
      await triggerMediaScan(req.deviceId, target);
      deletedCount++;
    } catch (err) {
      failed.push({ path: target, error: err.message });
    }
  }
  if (deletedCount > 0) {
    invalidateDeviceCache(req.deviceId, ['media:', 'doc:', 'files:', 'device_info']);
  }
  res.json({ success: failed.length === 0, deleted_count: deletedCount, failed });
});

const handleRename = async (req, res) => {
  const oldPath = req.query.old_path || (req.body && req.body.old_path);
  const newName = ((req.query.new_name || (req.body && req.body.new_name)) || '').trim();
  if (!oldPath || !newName) return res.status(400).json({ error: 'Missing parameters' });
  if (newName.includes('/') || newName === '.' || newName === '..') {
    return res.status(400).json({ error: '文件名不能包含斜杠或非法字符' });
  }
  if (!validateRemotePath(oldPath)) return res.status(403).json({ error: '无法重命名受保护的路径' });

  const dirPath = path.posix.dirname(oldPath.replace(/\/+$/, ''));
  const newPath = path.posix.join(dirPath, newName);

  try {
    await runAdbCommand(['shell', `mv ${quotePosix(oldPath)} ${quotePosix(newPath)}`], req.deviceId);
    invalidateLocalCache(req.deviceId, oldPath);
    invalidateDeviceCache(req.deviceId, ['media:', 'doc:', 'files:']);
    await triggerMediaScan(req.deviceId, oldPath);
    await triggerMediaScan(req.deviceId, newPath);
    res.json({ success: true, message: '重命名成功', new_path: newPath });
  } catch (err) {
    res.status(500).json({ error: `重命名失败: ${err.message}` });
  }
};

app.get('/api/rename_file', deviceIdRequired, handleRename);
app.post('/api/rename_file', deviceIdRequired, handleRename);

app.post('/api/check_exists', deviceIdRequired, async (req, res) => {
  const paths = (req.body && req.body.paths) || [];
  if (!Array.isArray(paths) || !paths.length) return res.json({ existing: [] });

  const existing = [];
  const batchSize = 80;
  for (let i = 0; i < paths.length; i += batchSize) {
    const chunk = paths.slice(i, i + batchSize).filter((p) => typeof p === 'string' && p.startsWith('/'));
    if (!chunk.length) continue;
    const checks = chunk.map((p) => `[ -e ${quotePosix(p)} ] && printf '%s\\n' ${quotePosix(p)}`).join(' ; ');
    try {
      const { stdout } = await runAdbCommand(['shell', checks], req.deviceId, 30000);
      for (const line of stdout.split('\n')) {
        const trimmed = line.trim();
        if (trimmed) existing.push(trimmed);
      }
    } catch (_) {}
  }
  res.json({ existing });
});

app.post('/api/upload', deviceIdRequired, async (req, res) => {
  const category = req.query.category || 'other';
  const targetDir = ((req.query.target_dir || (req.body && req.body.target_dir)) || '').trim();
  const relativePath = ((req.query.relative_path || (req.body && req.body.relative_path)) || '').trim();
  const skipExisting = (req.query.skip_existing ?? '1') === '1';

  if (!req.files || !req.files.file || !req.files.file.name) {
    return res.status(400).json({ error: 'Missing file' });
  }

  const file = req.files.file;
  const safeName = path.posix.basename(file.name.replace(/\\/g, '/'));
  const relParts = relativePath.replace(/\\/g, '/').split('/').filter((p) => p && p !== '.' && p !== '..');
  const relSubpath = relParts.length ? relParts.join('/') : safeName;
  const relSubdir = relParts.length > 1 ? relParts.slice(0, -1).join('/') : '';

  const basePhoneDir = (targetDir && targetDir.startsWith('/'))
    ? `${targetDir.replace(/\/+$/, '')}/`
    : `/sdcard/PC/${sanitizeFilename(category)}/`;
  const phoneDir = relSubdir ? `${basePhoneDir}${relSubdir}/` : basePhoneDir;
  const phonePath = `${basePhoneDir}${relSubpath}`;

  if (skipExisting) {
    try {
      const { stdout } = await runAdbCommand(['shell', `[ -e ${quotePosix(phonePath)} ] && echo EXISTS`], req.deviceId, 15000);
      if (stdout.includes('EXISTS')) {
        return res.json({ success: true, skipped: true, message: 'File already exists, skipped', filename: safeName, phonedir: phoneDir, phone_path: phonePath });
      }
    } catch (_) {}
  }

  const tempDir = path.join(UPLOADS_DIR, sanitizeFilename(category));
  ensureDirectory(tempDir);
  const localPath = path.join(tempDir, `${hashKey(relSubpath)}_${sanitizeFilename(safeName)}`);

  try {
    await file.mv(localPath);
    await runAdbCommand(['shell', `mkdir -p ${quotePosix(phoneDir)}`], req.deviceId);
    await runAdbCommand(['push', path.resolve(localPath), phonePath], req.deviceId);
    await triggerMediaScan(req.deviceId, phonePath);
    invalidateDeviceCache(req.deviceId, ['media:', 'doc:', 'files:', 'device_info']);
    res.json({ success: true, message: 'Uploaded successfully', filename: safeName, phonedir: phoneDir, phone_path: phonePath });
  } catch (err) {
    logger.error(`Upload error: ${err.message}`);
    res.status(500).json({ error: err.message || 'Upload failed' });
  } finally {
    if (fs.existsSync(localPath)) {
      try { fs.unlinkSync(localPath); } catch (_) {}
    }
  }
});

app.post('/api/copy_move', deviceIdRequired, async (req, res) => {
  const { paths = [], target_dir = '', mode = 'move' } = req.body || {};
  if (!Array.isArray(paths) || !paths.length || !target_dir.startsWith('/')) {
    return res.status(400).json({ error: 'Invalid paths or target_dir' });
  }
  if (mode !== 'move' && mode !== 'copy') {
    return res.status(400).json({ error: 'Invalid mode' });
  }

  const destDir = target_dir.replace(/\/+$/, '') + '/';
  try {
    await runAdbCommand(['shell', `mkdir -p ${quotePosix(destDir)}`], req.deviceId);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }

  const succeeded = [];
  const failed = [];
  for (const src of paths) {
    if (!validateRemotePath(src)) {
      failed.push({ path: src, error: '受保护路径' });
      continue;
    }
    const name = path.posix.basename(src.replace(/\/+$/, ''));
    const dest = destDir + name;
    if (src.replace(/\/+$/, '') === dest.replace(/\/+$/, '')) continue;
    try {
      const cmd = mode === 'move'
        ? `mv ${quotePosix(src)} ${quotePosix(dest)}`
        : `cp -r ${quotePosix(src)} ${quotePosix(dest)}`;
      await runAdbCommand(['shell', cmd], req.deviceId);
      if (mode === 'move') {
        invalidateLocalCache(req.deviceId, src);
        await triggerMediaScan(req.deviceId, src);
      }
      await triggerMediaScan(req.deviceId, dest);
      succeeded.push(dest);
    } catch (err) {
      failed.push({ path: src, error: err.message });
    }
  }
  if (succeeded.length > 0) {
    invalidateDeviceCache(req.deviceId, ['media:', 'doc:', 'files:']);
  }
  res.json({ success: failed.length === 0, count: succeeded.length, failed });
});

// =================== 文件下载 / 预览 / 缩略图 API ===================

app.get('/api/file', deviceIdRequired, async (req, res) => {
  const { file_path, category = 'files', file_name, download = '1' } = req.query;
  if (!file_path || !file_name) return res.status(400).json({ error: 'Missing required parameters' });

  const { localFile, error } = await downloadOrGetLocal(req.deviceId, category, file_path, file_name);
  if (!localFile) return res.status(500).json({ error: 'File transfer failed', details: error });

  const encoded = encodeURIComponent(file_name);
  const disposition = download === '1'
    ? `attachment; filename="${encoded}"; filename*=UTF-8''${encoded}`
    : `inline; filename="${encoded}"; filename*=UTF-8''${encoded}`;

  res.sendFile(localFile, {
    headers: {
      'Content-Disposition': disposition,
      'Content-Type': mime.lookup(file_name) || 'application/octet-stream'
    },
    dotfiles: 'allow'
  }, (err) => {
    if (err && !res.headersSent) res.status(500).json({ error: err.message });
  });
});

app.get('/api/preview', deviceIdRequired, async (req, res) => {
  const { file_path, category = 'files', file_name } = req.query;
  if (!file_path || !file_name) return res.status(400).json({ error: 'Missing parameters' });

  const { localFile, error } = await downloadOrGetLocal(req.deviceId, category, file_path, file_name);
  if (!localFile) return res.status(500).json({ error: 'File transfer failed', details: error });

  const encoded = encodeURIComponent(file_name);
  res.set({
    'Content-Disposition': `inline; filename="${encoded}"; filename*=UTF-8''${encoded}`,
    'Content-Type': mime.lookup(file_name) || 'application/octet-stream',
    'Access-Control-Allow-Origin': '*'
  });
  res.sendFile(localFile, { dotfiles: 'allow' }, (err) => {
    if (err && !res.headersSent) res.status(500).json({ error: err.message });
  });
});

app.get('/api/text_preview', deviceIdRequired, async (req, res) => {
  const { file_path, category = 'document', file_name } = req.query;
  if (!file_path || !file_name) return res.status(400).json({ error: 'Missing parameters' });

  const { localFile, error } = await downloadOrGetLocal(req.deviceId, category, file_path, file_name);
  if (!localFile) return res.status(500).json({ error: 'File transfer failed', details: error });

  try {
    const stat = fs.statSync(localFile);
    const truncated = stat.size > MAX_TEXT_PREVIEW_BYTES;
    const readBytes = Math.min(stat.size, MAX_TEXT_PREVIEW_BYTES);
    const buffer = Buffer.alloc(readBytes);
    const fd = fs.openSync(localFile, 'r');
    fs.readSync(fd, buffer, 0, readBytes, 0);
    fs.closeSync(fd);
    res.json({ content: buffer.toString('utf8'), truncated, size: stat.size });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/thumbnail', deviceIdRequired, async (req, res) => {
  const { file_path, category = 'images', file_name } = req.query;
  if (!file_path || !file_name) return res.status(400).json({ error: 'Missing required parameters' });

  const thumbPath = getThumbCachePath(req.deviceId, file_path);
  if (fs.existsSync(thumbPath) && fs.statSync(thumbPath).size > 0) {
    res.set({ 'Cache-Control': 'public, max-age=86400', 'Content-Type': 'image/jpeg' });
    return res.sendFile(thumbPath, { dotfiles: 'allow' });
  }

  const { localFile, error } = await downloadOrGetLocal(req.deviceId, category, file_path, file_name);
  if (!localFile) return res.status(500).json({ error: 'File transfer failed', details: error });

  const generated = await generateThumbnail(localFile, thumbPath);
  if (!generated) {
    const mimeType = mime.lookup(file_name) || '';
    if (mimeType.startsWith('image/')) {
      res.set({ 'Cache-Control': 'public, max-age=86400', 'Content-Type': mimeType });
      return res.sendFile(localFile, { dotfiles: 'allow' });
    }
    return res.status(500).json({ error: 'Thumbnail generation failed' });
  }

  res.set({ 'Cache-Control': 'public, max-age=86400', 'Content-Type': 'image/jpeg' });
  res.sendFile(generated, { dotfiles: 'allow' });
});

// =================== 启动服务器 ===================

const startServer = async () => {
  ensureDirectory(STORAGE_DIR);
  ensureDirectory(CACHE_DIR);

  if (typeof verifyInstallation === 'function') {
    for (const tool of [{ name: 'adb', installer: installAdb }, { name: 'ffmpeg', installer: installFfmpeg }]) {
      const { success, message } = await verifyInstallation(tool.name);
      logger.info(`${tool.name} 验证结果: ${success}, 信息: ${message}`);
      if (!success && tool.installer) {
        const res = await tool.installer();
        logger.info(`${tool.name} 安装结果: ${res.success}, 信息: ${res.message}`);
      }
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    logger.info(`Android File Manager (Node.js) 运行在 http://0.0.0.0:${PORT}`);
    logger.info(`存储目录: ${STORAGE_DIR}`);
  });
};

startServer().catch((err) => {
  logger.error(`服务器启动失败: ${err.message}`);
  process.exit(1);
});
