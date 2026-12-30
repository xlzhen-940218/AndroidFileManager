package com.androidfilemanager.server

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.media.MediaScannerConnection
import android.media.ThumbnailUtils
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.provider.MediaStore
import android.util.Size
import android.webkit.MimeTypeMap
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class AndroidMediaProvider(private val context: Context) {

    data class MediaItem(
        val id: String,
        val data: String,
        val displayName: String,
        val size: Long,
        val mimeType: String,
        val dateAdded: Long,
        val path: String,
        val isDir: Boolean = false,
        val width: Int = 0,
        val height: Int = 0,
        val duration: Long = 0L
    ) {
        fun toJson(): JSONObject = JSONObject().apply {
            put("_id", id)
            put("_data", data)
            put("_display_name", displayName)
            put("_size", size)
            put("mime_type", mimeType)
            put("date_added", dateAdded)
            put("path", path)
            if (isDir) put("is_dir", true)
            if (width > 0) put("width", width)
            if (height > 0) put("height", height)
            if (duration > 0) put("duration", duration)
        }
    }

    private val indexCache = ConcurrentHashMap<String, List<MediaItem>>()
    private val thumbCacheDir = File(context.cacheDir, "thumbnails").apply { mkdirs() }

    companion object {
        private val DOC_EXTS = mapOf(
            "document" to setOf("pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "md", "csv", "json", "xml", "log", "odt", "ods", "odp", "rtf"),
            "zip" to setOf("zip", "rar", "7z", "tar", "gz", "bz2", "xz", "tgz"),
            "apk" to setOf("apk", "apks", "xapk")
        )
        private val PROTECTED = setOf("/", "/sdcard", "/storage", "/storage/emulated", "/storage/emulated/0", "/system", "/data")
        const val MAX_TEXT_PREVIEW_BYTES = 512 * 1024
    }

    @Suppress("DEPRECATION")
    fun getRootStorageDir(): File = Environment.getExternalStorageDirectory()

    fun resolveRemotePath(rawPath: String): File {
        val cleaned = rawPath.trim()
        val rootPath = getRootStorageDir().absolutePath
        return when {
            cleaned == "/sdcard" || cleaned == "/sdcard/" -> File(rootPath)
            cleaned.startsWith("/sdcard/") -> File(rootPath, cleaned.removePrefix("/sdcard/"))
            else -> File(cleaned)
        }
    }

    fun isProtectedPath(rawPath: String): Boolean {
        val norm = rawPath.trim().trimEnd('/').ifEmpty { "/" }
        return norm in PROTECTED || norm == getRootStorageDir().absolutePath.trimEnd('/')
    }

    fun invalidateCache(prefixes: List<String>? = null) {
        if (prefixes.isNullOrEmpty()) {
            indexCache.clear()
        } else {
            indexCache.keys.filter { k -> prefixes.any { k.startsWith(it) } }.forEach { indexCache.remove(it) }
        }
    }

    fun getDisplayDeviceName(): String {
        val brand = Build.BRAND ?: ""
        val model = Build.MODEL ?: "Android"
        return if (brand.isBlank() || model.lowercase(Locale.ROOT).startsWith(brand.lowercase(Locale.ROOT))) {
            model
        } else {
            "${brand.replaceFirstChar { it.uppercase(Locale.ROOT) }} $model"
        }
    }

    fun getDeviceInfoJson(): JSONObject {
        val stat = StatFs(getRootStorageDir().absolutePath)
        val totalBytes = stat.totalBytes.toDouble()
        val availBytes = stat.availableBytes.toDouble()
        val usedBytes = (totalBytes - availBytes).coerceAtLeast(0.0)
        val gb = 1024.0 * 1024.0 * 1024.0

        val batteryIntent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, 0) ?: 0
        val scale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val batteryPct = if (scale > 0) (level * 100 / scale) else 0
        val status = batteryIntent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL

        return JSONObject().apply {
            put("serial", "local")
            put("cover_img", "/screenshot/local")
            put("phone_name", getDisplayDeviceName())
            put("brand", Build.BRAND ?: "")
            put("model", Build.MODEL ?: "")
            put("android_version", Build.VERSION.RELEASE ?: "")
            put("storage_total_size", Math.round((totalBytes / gb) * 100.0) / 100.0)
            put("storage_use_size", Math.round((usedBytes / gb) * 100.0) / 100.0)
            put("storage_avail_size", Math.round((availBytes / gb) * 100.0) / 100.0)
            put("battery_use", batteryPct)
            put("battery_charging", charging)
        }
    }

    fun paginateJson(
        items: List<MediaItem>,
        pageParam: String?,
        pageSizeParam: String?,
        sortField: String?,
        order: String?,
        query: String?,
        isFileManager: Boolean
    ): String {
        if (pageParam == null) {
            val arr = JSONArray()
            items.forEach { arr.put(it.toJson()) }
            return arr.toString()
        }

        val q = (query ?: "").trim().lowercase(Locale.ROOT)
        val filtered = if (q.isEmpty()) items else items.filter { it.displayName.lowercase(Locale.ROOT).contains(q) }

        val desc = (order ?: "desc").lowercase(Locale.ROOT) != "asc"
        val cmp = when (sortField ?: "date") {
            "name" -> compareBy<MediaItem> { it.displayName.lowercase(Locale.ROOT) }
            "size" -> compareBy<MediaItem> { it.size }
            else -> compareBy<MediaItem> { it.dateAdded }
        }.let { if (desc) it.reversed() else it }

        val ordered = if (isFileManager) {
            filtered.sortedWith(compareByDescending<MediaItem> { it.isDir }.then(cmp))
        } else {
            filtered.sortedWith(cmp)
        }

        val pageSize = (pageSizeParam?.toIntOrNull() ?: 36).coerceAtLeast(1)
        val total = ordered.size
        val totalPages = if (total > 0) ((total + pageSize - 1) / pageSize).coerceAtLeast(1) else 1
        val page = (pageParam.toIntOrNull() ?: 1).coerceIn(1, totalPages)
        val start = (page - 1) * pageSize
        val end = (start + pageSize).coerceAtMost(total)

        val arr = JSONArray()
        for (i in start until end) {
            arr.put(ordered[i].toJson())
        }
        val totalSize = ordered.sumOf { if (it.isDir) 0L else it.size }

        return JSONObject().apply {
            put("items", arr)
            put("total", total)
            put("total_size", totalSize)
            put("page", page)
            put("page_size", pageSize)
            put("total_pages", totalPages)
        }.toString()
    }

    @Suppress("DEPRECATION")
    fun getMediaList(type: String, forceRefresh: Boolean = false): List<MediaItem> {
        val cacheKey = "media:$type"
        if (!forceRefresh) {
            indexCache[cacheKey]?.let { return it }
        }

        val uri = when (type) {
            "image" -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
            "video" -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
            "audio" -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
            else -> return emptyList()
        }

        val projection = mutableListOf(
            MediaStore.MediaColumns._ID,
            MediaStore.MediaColumns.DATA,
            MediaStore.MediaColumns.MIME_TYPE,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.DATE_ADDED
        )
        if (type == "image" || type == "video") {
            projection.add(MediaStore.MediaColumns.WIDTH)
            projection.add(MediaStore.MediaColumns.HEIGHT)
        }
        if (type == "video" || type == "audio") {
            projection.add("duration")
        }

        val list = ArrayList<MediaItem>()
        context.contentResolver.query(
            uri,
            projection.toTypedArray(),
            null,
            null,
            "${MediaStore.MediaColumns.DATE_ADDED} DESC"
        )?.use { cursor ->
            val idIdx = cursor.getColumnIndex(MediaStore.MediaColumns._ID)
            val dataIdx = cursor.getColumnIndex(MediaStore.MediaColumns.DATA)
            val mimeIdx = cursor.getColumnIndex(MediaStore.MediaColumns.MIME_TYPE)
            val sizeIdx = cursor.getColumnIndex(MediaStore.MediaColumns.SIZE)
            val nameIdx = cursor.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME)
            val dateIdx = cursor.getColumnIndex(MediaStore.MediaColumns.DATE_ADDED)
            val wIdx = cursor.getColumnIndex(MediaStore.MediaColumns.WIDTH)
            val hIdx = cursor.getColumnIndex(MediaStore.MediaColumns.HEIGHT)
            val durIdx = cursor.getColumnIndex("duration")

            while (cursor.moveToNext()) {
                val dataPath = if (dataIdx >= 0) cursor.getString(dataIdx) else null
                if (dataPath.isNullOrBlank()) continue
                val fileObj = File(dataPath)
                if (!fileObj.exists()) continue

                val displayName = (if (nameIdx >= 0) cursor.getString(nameIdx) else null)
                    ?.takeIf { it.isNotBlank() } ?: fileObj.name
                var size = if (sizeIdx >= 0) cursor.getLong(sizeIdx) else 0L
                if (size <= 0L) size = fileObj.length()
                val mime = (if (mimeIdx >= 0) cursor.getString(mimeIdx) else null)
                    ?: guessMimeType(displayName)
                val dateAdded = if (dateIdx >= 0) cursor.getLong(dateIdx) else (fileObj.lastModified() / 1000L)

                list.add(
                    MediaItem(
                        id = if (idIdx >= 0) cursor.getString(idIdx) else sha1Short(dataPath),
                        data = dataPath,
                        displayName = displayName,
                        size = size,
                        mimeType = mime,
                        dateAdded = dateAdded,
                        path = (fileObj.parent ?: "/") + "/",
                        width = if (wIdx >= 0) cursor.getInt(wIdx) else 0,
                        height = if (hIdx >= 0) cursor.getInt(hIdx) else 0,
                        duration = if (durIdx >= 0) cursor.getLong(durIdx) else 0L
                    )
                )
            }
        }

        indexCache[cacheKey] = list
        return list
    }

    @Suppress("DEPRECATION")
    fun getDocuments(docType: String, forceRefresh: Boolean = false): List<MediaItem> {
        val allowed = DOC_EXTS[docType] ?: return emptyList()
        val cacheKey = "doc:$docType"
        if (!forceRefresh) {
            indexCache[cacheKey]?.let { return it }
        }

        val uri = MediaStore.Files.getContentUri("external")
        val projection = arrayOf(
            MediaStore.Files.FileColumns._ID,
            MediaStore.Files.FileColumns.DATA,
            MediaStore.Files.FileColumns.MIME_TYPE,
            MediaStore.Files.FileColumns.SIZE,
            MediaStore.Files.FileColumns.DISPLAY_NAME,
            MediaStore.Files.FileColumns.DATE_ADDED
        )

        val list = ArrayList<MediaItem>()
        context.contentResolver.query(
            uri,
            projection,
            null,
            null,
            "${MediaStore.Files.FileColumns.DATE_ADDED} DESC"
        )?.use { cursor ->
            val idIdx = cursor.getColumnIndex(MediaStore.Files.FileColumns._ID)
            val dataIdx = cursor.getColumnIndex(MediaStore.Files.FileColumns.DATA)
            val mimeIdx = cursor.getColumnIndex(MediaStore.Files.FileColumns.MIME_TYPE)
            val sizeIdx = cursor.getColumnIndex(MediaStore.Files.FileColumns.SIZE)
            val nameIdx = cursor.getColumnIndex(MediaStore.Files.FileColumns.DISPLAY_NAME)
            val dateIdx = cursor.getColumnIndex(MediaStore.Files.FileColumns.DATE_ADDED)

            while (cursor.moveToNext()) {
                val dataPath = if (dataIdx >= 0) cursor.getString(dataIdx) else null
                if (dataPath.isNullOrBlank()) continue
                val ext = dataPath.substringAfterLast('.', "").lowercase(Locale.ROOT)
                if (ext !in allowed) continue
                val fileObj = File(dataPath)
                if (!fileObj.exists() || fileObj.isDirectory) continue

                val displayName = (if (nameIdx >= 0) cursor.getString(nameIdx) else null)
                    ?.takeIf { it.isNotBlank() } ?: fileObj.name
                var size = if (sizeIdx >= 0) cursor.getLong(sizeIdx) else 0L
                if (size <= 0L) size = fileObj.length()
                val mime = (if (mimeIdx >= 0) cursor.getString(mimeIdx) else null)
                    ?: guessMimeType(displayName)
                val dateAdded = if (dateIdx >= 0) cursor.getLong(dateIdx) else (fileObj.lastModified() / 1000L)

                list.add(
                    MediaItem(
                        id = if (idIdx >= 0) cursor.getString(idIdx) else sha1Short(dataPath),
                        data = dataPath,
                        displayName = displayName,
                        size = size,
                        mimeType = mime,
                        dateAdded = dateAdded,
                        path = (fileObj.parent ?: "/") + "/"
                    )
                )
            }
        }

        indexCache[cacheKey] = list
        return list
    }

    fun getFiles(rawPath: String, forceRefresh: Boolean = false): List<MediaItem> {
        val dir = resolveRemotePath(rawPath)
        val normPath = dir.absolutePath.trimEnd('/') + "/"
        val cacheKey = "files:$normPath"
        if (!forceRefresh) {
            indexCache[cacheKey]?.let { return it }
        }

        val children = dir.listFiles()?.sortedWith(
            compareByDescending<File> { it.isDirectory }.thenBy { it.name.lowercase(Locale.ROOT) }
        ) ?: emptyList()

        val list = ArrayList<MediaItem>(children.size)
        for (f in children) {
            if (f.name == "." || f.name == "..") continue
            val isDir = f.isDirectory
            list.add(
                MediaItem(
                    id = sha1Short(f.absolutePath),
                    data = f.absolutePath,
                    displayName = f.name,
                    size = if (isDir) 0L else f.length(),
                    mimeType = if (isDir) "inode/directory" else guessMimeType(f.name),
                    dateAdded = f.lastModified() / 1000L,
                    path = normPath,
                    isDir = isDir
                )
            )
        }

        indexCache[cacheKey] = list
        return list
    }

    fun getOrCreateThumbnail(file: File): File? {
        if (!file.exists() || !file.isFile) return null
        val key = sha1Short("${file.absolutePath}:${file.lastModified()}")
        val thumbFile = File(thumbCacheDir, "${key}_thumb.jpg")
        if (thumbFile.exists() && thumbFile.length() > 0) return thumbFile

        val mime = guessMimeType(file.name)
        val bitmap: Bitmap? = runCatching {
            when {
                mime.startsWith("video/") -> {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ThumbnailUtils.createVideoThumbnail(file, Size(480, 480), null)
                    } else {
                        val retriever = MediaMetadataRetriever()
                        try {
                            retriever.setDataSource(file.absolutePath)
                            retriever.frameAtTime
                        } finally {
                            retriever.release()
                        }
                    }
                }
                mime.startsWith("image/") -> {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ThumbnailUtils.createImageThumbnail(file, Size(480, 480), null)
                    } else {
                        decodeSampledBitmap(file, 480, 480)
                    }
                }
                else -> null
            }
        }.getOrNull()

        if (bitmap != null) {
            runCatching {
                FileOutputStream(thumbFile).use { out ->
                    bitmap.compress(Bitmap.CompressFormat.JPEG, 82, out)
                }
                bitmap.recycle()
            }
            if (thumbFile.exists() && thumbFile.length() > 0) return thumbFile
        }
        return if (mime.startsWith("image/")) file else null
    }

    private fun decodeSampledBitmap(file: File, reqW: Int, reqH: Int): Bitmap? {
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, opts)
        var inSampleSize = 1
        if (opts.outHeight > reqH || opts.outWidth > reqW) {
            val halfH = opts.outHeight / 2
            val halfW = opts.outWidth / 2
            while ((halfH / inSampleSize) >= reqH && (halfW / inSampleSize) >= reqW) {
                inSampleSize *= 2
            }
        }
        opts.inJustDecodeBounds = false
        opts.inSampleSize = inSampleSize
        return BitmapFactory.decodeFile(file.absolutePath, opts)
    }

    fun scanMedia(paths: List<String>) {
        if (paths.isEmpty()) return
        runCatching {
            MediaScannerConnection.scanFile(context, paths.toTypedArray(), null, null)
        }
    }

    fun createZipFile(items: List<Pair<String, String>>): File {
        val tmpZip = File.createTempFile("afm_batch_", ".zip", context.cacheDir)
        val usedNames = HashSet<String>()
        ZipOutputStream(FileOutputStream(tmpZip)).use { zos ->
            val buf = ByteArray(16 * 1024)
            for ((filePath, displayName) in items) {
                val f = resolveRemotePath(filePath)
                if (!f.exists() || !f.isFile) continue
                var entryName = displayName.ifBlank { f.name }
                if (entryName in usedNames) {
                    val dot = entryName.lastIndexOf('.')
                    val stem = if (dot > 0) entryName.substring(0, dot) else entryName
                    val ext = if (dot > 0) entryName.substring(dot) else ""
                    var idx = 2
                    while ("${stem}_$idx$ext" in usedNames) idx++
                    entryName = "${stem}_$idx$ext"
                }
                usedNames.add(entryName)
                zos.putNextEntry(ZipEntry(entryName))
                FileInputStream(f).use { fis ->
                    var read: Int
                    while (fis.read(buf).also { read = it } != -1) {
                        zos.write(buf, 0, read)
                    }
                }
                zos.closeEntry()
            }
        }
        return tmpZip
    }

    fun guessMimeType(fileName: String): String {
        val ext = fileName.substringAfterLast('.', "").lowercase(Locale.ROOT)
        return when (ext) {
            "html", "htm" -> "text/html; charset=utf-8"
            "css" -> "text/css; charset=utf-8"
            "js" -> "application/javascript; charset=utf-8"
            "json" -> "application/json; charset=utf-8"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "gif" -> "image/gif"
            "svg" -> "image/svg+xml"
            "mp4" -> "video/mp4"
            "webm" -> "video/webm"
            "mp3" -> "audio/mpeg"
            "wav" -> "audio/wav"
            "pdf" -> "application/pdf"
            "apk" -> "application/vnd.android.package-archive"
            "zip" -> "application/zip"
            else -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
        }
    }

    private fun sha1Short(text: String): String {
        val md = MessageDigest.getInstance("SHA-1")
        return md.digest(text.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(Locale.US, it) }
            .take(16)
    }
}
