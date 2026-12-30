package com.androidfilemanager.server

import android.content.Context
import fi.iki.elonen.NanoHTTPD
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.InputStream
import java.net.URLEncoder
import java.util.Locale
import java.util.UUID

class FileServer(
    private val context: Context,
    port: Int = DEFAULT_PORT
) : NanoHTTPD("0.0.0.0", port) {

    companion object {
        const val DEFAULT_PORT = 15001
        private const val COOKIE_NAME = "afm_token"
        private const val COOKIE_DEVICE_ID = "afm_device_id"

        private val IMAGE_EXTS = setOf("jpg", "jpeg", "png", "gif", "webp", "bmp", "heic", "heif", "svg", "ico", "tif", "tiff")
        private val VIDEO_EXTS = setOf("mp4", "mkv", "webm", "avi", "mov", "wmv", "flv", "3gp", "m4v", "ts")
        private val AUDIO_EXTS = setOf("mp3", "wav", "flac", "aac", "ogg", "m4a", "wma", "opus", "amr")
        private val DOC_EXTS = setOf("pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "md", "csv", "json", "xml", "log", "odt", "ods", "odp", "rtf")
        private val ZIP_EXTS = setOf("zip", "rar", "7z", "tar", "gz", "bz2", "xz", "tgz")
        private val APK_EXTS = setOf("apk", "apks", "xapk")
    }

    private val media = AndroidMediaProvider(context)

    override fun serve(session: IHTTPSession): Response {
        val uri = session.uri ?: "/"
        val method = session.method
        val clientIp = session.remoteIpAddress ?: "LAN"

        return try {
            // 1. 静态资源无需授权（供 auth.html 和 index.html 加载样式/脚本）
            if (uri.startsWith("/static/")) {
                return serveAsset("web$uri")
            }

            // 2. 授权相关接口
            when (uri) {
                "/api/auth/status" -> return handleAuthStatus(session)
                "/api/auth/request" -> if (method == Method.POST) return handleAuthRequest(session, clientIp)
                "/api/auth/verify" -> if (method == Method.POST) return handleAuthVerify(session, clientIp)
            }

            // 3. 检查会话 Cookie 授权状态与分级权限
            val token = extractCookie(session, COOKIE_NAME)
            val authSession = AuthManager.getSession(token)

            if (authSession == null) {
                return if (uri == "/" || uri == "/index.html" || uri == "/auth.html") {
                    serveAsset("web/auth.html")
                } else {
                    jsonResponse(
                        Response.Status.UNAUTHORIZED,
                        JSONObject().put("error", "Unauthorized").put("auth_required", true)
                    )
                }
            }

            val scope = authSession.scope

            // 4. 页面路由
            if (uri == "/" || uri == "/index.html") {
                return serveAsset("web/index.html")
            }
            if (uri == "/auth.html") {
                val resp = newFixedLengthResponse(Response.Status.REDIRECT, MIME_PLAINTEXT, "")
                resp.addHeader("Location", "/index.html?id=local")
                return resp
            }

            // 5. 业务 API 路由（与 PC 版 Python/Node.js 100% 兼容，并强制校验分级权限）
            when {
                uri == "/api/get_device" -> handleGetDevice()
                uri == "/api/device_info" && method == Method.POST ->
                    jsonResponse(Response.Status.OK, media.getDeviceInfoJson())
                uri.startsWith("/screenshot/") -> handleDevicePlaceholder()
                uri == "/api/storagedir" -> {
                    val effectiveRoot = if (scope.mode == AuthManager.ScopeMode.FOLDER && scope.folderPaths.size == 1) {
                        scope.folderPaths.first()
                    } else {
                        media.getRootStorageDir().absolutePath
                    }
                    jsonResponse(Response.Status.OK, JSONObject().put("storage_dir", effectiveRoot))
                }
                uri == "/api/get_images" -> handleCategoryList(session, scope, "image") {
                    media.getMediaList("image", param(session, "refresh") == "1")
                }
                uri == "/api/get_videos" -> handleCategoryList(session, scope, "video") {
                    media.getMediaList("video", param(session, "refresh") == "1")
                }
                uri == "/api/get_audios" -> handleCategoryList(session, scope, "audio") {
                    media.getMediaList("audio", param(session, "refresh") == "1")
                }
                uri == "/api/get_documents" -> {
                    val docType = param(session, "document_type") ?: "document"
                    handleCategoryList(session, scope, docType) {
                        media.getDocuments(docType, param(session, "refresh") == "1")
                    }
                }
                uri == "/api/get_files" -> handleGetFiles(session, scope)
                uri == "/api/mkdir" && method == Method.POST -> handleMkdir(session, scope)
                uri == "/api/delete_file" -> handleDeleteFile(session, scope)
                uri == "/api/batch_delete" && method == Method.POST -> handleBatchDelete(session, scope)
                uri == "/api/rename_file" -> handleRenameFile(session, scope)
                uri == "/api/copy_move" && method == Method.POST -> handleCopyMove(session, scope)
                uri == "/api/check_exists" && method == Method.POST -> handleCheckExists(session, scope)
                uri == "/api/upload" && method == Method.POST -> handleUpload(session, scope)
                uri == "/api/batch_zip" && method == Method.POST -> handleBatchZip(session, scope)
                uri == "/api/file" -> handleFileStream(session, scope, asDownload = (param(session, "download") ?: "1") == "1")
                uri == "/api/preview" -> handleFileStream(session, scope, asDownload = false)
                uri == "/api/text_preview" -> handleTextPreview(session, scope)
                uri == "/api/thumbnail" -> handleThumbnail(session, scope)
                else -> jsonResponse(Response.Status.NOT_FOUND, JSONObject().put("error", "Not found"))
            }
        } catch (e: Exception) {
            jsonResponse(
                Response.Status.INTERNAL_ERROR,
                JSONObject().put("error", e.message ?: "Internal server error")
            )
        }
    }

    // =================== 分级权限校验 ===================

    private fun canonicalize(file: File): String {
        return runCatching { file.canonicalPath }.getOrDefault(file.absolutePath)
    }

    private fun isInsideDir(target: File, baseDir: File): Boolean {
        val targetPath = canonicalize(target)
        val basePath = canonicalize(baseDir).trimEnd(File.separatorChar)
        return targetPath == basePath || targetPath.startsWith(basePath + File.separatorChar)
    }

    private fun classifyFile(file: File): String {
        val ext = file.name.substringAfterLast('.', "").lowercase(Locale.ROOT)
        return when (ext) {
            in IMAGE_EXTS -> "image"
            in VIDEO_EXTS -> "video"
            in AUDIO_EXTS -> "audio"
            in DOC_EXTS -> "document"
            in ZIP_EXTS -> "zip"
            in APK_EXTS -> "apk"
            else -> "other"
        }
    }

    private fun isPathWithinRootStorage(file: File): Boolean {
        return isInsideDir(file, media.getRootStorageDir())
    }

    private fun isInsideAnyAllowedFolder(scope: AuthManager.AccessScope, file: File): Boolean {
        if (scope.folderPaths.isEmpty()) return false
        return scope.folderPaths.any { isInsideDir(file, File(it)) }
    }

    private fun isFileAllowed(scope: AuthManager.AccessScope, file: File): Boolean {
        if (!isPathWithinRootStorage(file)) return false
        return when (scope.mode) {
            AuthManager.ScopeMode.FULL -> true
            AuthManager.ScopeMode.FOLDER -> isInsideAnyAllowedFolder(scope, file)
            AuthManager.ScopeMode.CATEGORIES -> {
                if (file.isDirectory) false
                else classifyFile(file) in scope.categories
            }
        }
    }

    private fun isFolderRootSelf(scope: AuthManager.AccessScope, file: File): Boolean {
        if (scope.mode != AuthManager.ScopeMode.FOLDER || scope.folderPaths.isEmpty()) return false
        val target = canonicalize(file).trimEnd(File.separatorChar)
        return scope.folderPaths.any { canonicalize(File(it)).trimEnd(File.separatorChar) == target }
    }

    private fun forbiddenResponse(): Response {
        return jsonResponse(
            Response.Status.FORBIDDEN,
            JSONObject().put("error", "Access denied by authorization scope").put("forbidden", true)
        )
    }

    // =================== 授权处理 ===================

    private fun handleAuthStatus(session: IHTTPSession): Response {
        val (deviceId, isNewDeviceId) = resolveOrCreateDeviceId(session)
        val token = extractCookie(session, COOKIE_NAME)
        val authSession = AuthManager.getSession(token)
        val obj = JSONObject()
            .put("authorized", authSession != null)
            .put("device_name", media.getDisplayDeviceName())
        if (authSession != null) {
            obj.put("scope", authSession.scope.toJson())
        }
        val resp = jsonResponse(Response.Status.OK, obj)
        if (isNewDeviceId) {
            resp.addHeader("Set-Cookie", "$COOKIE_DEVICE_ID=$deviceId; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000")
        }
        return resp
    }

    private fun resolveOrCreateDeviceId(session: IHTTPSession): Pair<String, Boolean> {
        val existing = extractCookie(session, COOKIE_DEVICE_ID)?.trim()
        if (!existing.isNullOrBlank()) return existing to false
        return UUID.randomUUID().toString().replace("-", "") to true
    }

    private fun handleAuthRequest(session: IHTTPSession, clientIp: String): Response {
        val (deviceId, isNewDeviceId) = resolveOrCreateDeviceId(session)
        val pending = AuthManager.generateAuthCodeForDevice(context, clientIp, deviceId)
        val scopeSummary = ScopeFormatter.formatScope(context, pending.scope)
        NotificationHelper.showAuthCodeNotification(context, pending.code, clientIp, scopeSummary)
        val resp = jsonResponse(
            Response.Status.OK,
            JSONObject()
                .put("success", true)
                .put("expires_in", AuthManager.CODE_TTL_MS / 1000L)
        )
        if (isNewDeviceId) {
            resp.addHeader("Set-Cookie", "$COOKIE_DEVICE_ID=$deviceId; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000")
        }
        return resp
    }

    private fun handleAuthVerify(session: IHTTPSession, clientIp: String): Response {
        val (deviceId, isNewDeviceId) = resolveOrCreateDeviceId(session)
        val body = readJsonBody(session)
        val code = body.optString("code", "").trim()
        val authSession = AuthManager.verifyCode(context, code, clientIp, deviceId)
            ?: return jsonResponse(
                Response.Status.UNAUTHORIZED,
                JSONObject().put("success", false).put("error", "Invalid or expired code")
            )

        val resp = jsonResponse(
            Response.Status.OK,
            JSONObject()
                .put("success", true)
                .put("scope", authSession.scope.toJson())
        )
        val maxAgePart = if (authSession.expiresAt > 0L) {
            val sec = ((authSession.expiresAt - System.currentTimeMillis()) / 1000L).coerceAtLeast(60L)
            "; Max-Age=$sec"
        } else {
            ""
        }
        resp.addHeader("Set-Cookie", "$COOKIE_NAME=${authSession.token}; Path=/; HttpOnly; SameSite=Lax$maxAgePart")
        return resp
    }

    // =================== 分类与目录查询（带权限过滤） ===================

    private fun handleCategoryList(
        session: IHTTPSession,
        scope: AuthManager.AccessScope,
        category: String,
        loader: () -> List<AndroidMediaProvider.MediaItem>
    ): Response {
        if (scope.mode == AuthManager.ScopeMode.CATEGORIES && category !in scope.categories) {
            return forbiddenResponse()
        }
        val allItems = loader()
        val scopedItems = if (scope.mode == AuthManager.ScopeMode.FOLDER && scope.folderPaths.isNotEmpty()) {
            allItems.filter { isInsideAnyAllowedFolder(scope, File(it.data)) }
        } else {
            allItems
        }
        return paginateResponse(session, scopedItems, false)
    }

    private fun handleGetFiles(session: IHTTPSession, scope: AuthManager.AccessScope): Response {
        if (scope.mode == AuthManager.ScopeMode.CATEGORIES) {
            return forbiddenResponse()
        }
        var reqPath = param(session, "path") ?: "/sdcard/"
        if (scope.mode == AuthManager.ScopeMode.FOLDER) {
            if (scope.folderPaths.isEmpty()) return forbiddenResponse()
            val normReq = reqPath.trim().trimEnd('/')
            val rootPath = media.getRootStorageDir().absolutePath.trimEnd('/')
            if (normReq.isEmpty() || normReq == "/sdcard" || normReq == rootPath) {
                if (scope.folderPaths.size == 1) {
                    reqPath = scope.folderPaths.first()
                } else {
                    // 多个授权文件夹时，在虚拟根目录直接列出所有被授权的文件夹供切换
                    val virtualItems = scope.folderPaths.mapNotNull { fp ->
                        val f = File(fp)
                        if (!f.exists() || !f.isDirectory) return@mapNotNull null
                        val label = ScopeFormatter.shortenPath(f.absolutePath).trimStart('/').ifBlank { f.name }
                        AndroidMediaProvider.MediaItem(
                            id = "scope_${f.absolutePath.hashCode()}",
                            data = f.absolutePath,
                            displayName = label,
                            size = 0L,
                            mimeType = "inode/directory",
                            dateAdded = f.lastModified() / 1000L,
                            path = "/sdcard/",
                            isDir = true
                        )
                    }
                    return paginateResponse(session, virtualItems, true)
                }
            } else {
                val resolved = media.resolveRemotePath(reqPath)
                if (!isInsideAnyAllowedFolder(scope, resolved)) {
                    return forbiddenResponse()
                }
            }
        } else {
            val resolved = media.resolveRemotePath(reqPath)
            if (!isPathWithinRootStorage(resolved)) {
                return forbiddenResponse()
            }
        }
        return paginateResponse(session, media.getFiles(reqPath, param(session, "refresh") == "1"), true)
    }

    // =================== 设备与文件操作 ===================

    private fun handleGetDevice(): Response {
        val detail = JSONObject()
            .put("serial", "local")
            .put("state", "device")
            .put("model", media.getDisplayDeviceName())
        val payload = JSONObject()
            .put("connected", true)
            .put("devices", JSONArray().put("local"))
            .put("device_details", JSONArray().put(detail))
        return jsonResponse(Response.Status.OK, payload)
    }

    private fun handleDevicePlaceholder(): Response {
        val svg = """
            <svg xmlns="http://www.w3.org/2000/svg" width="160" height="320" viewBox="0 0 160 320">
              <rect width="160" height="320" rx="24" fill="#25232A"/>
              <circle cx="80" cy="140" r="34" fill="#4F378B"/>
              <text x="80" y="150" text-anchor="middle" fill="#EADDFF" font-size="24" font-family="sans-serif">LAN</text>
              <text x="80" y="205" text-anchor="middle" fill="#CAC4D0" font-size="13" font-family="sans-serif">Android</text>
            </svg>
        """.trimIndent()
        return newFixedLengthResponse(Response.Status.OK, "image/svg+xml", svg)
    }

    private fun handleMkdir(session: IHTTPSession, scope: AuthManager.AccessScope): Response {
        if (scope.mode == AuthManager.ScopeMode.CATEGORIES) return forbiddenResponse()
        val body = readJsonBody(session)
        val parentPath = body.optString("path", "/sdcard/").trimEnd('/') + "/"
        val folderName = body.optString("name", "").trim()
        if (folderName.isBlank() || folderName.contains('/') || folderName == "." || folderName == "..") {
            return jsonResponse(Response.Status.BAD_REQUEST, JSONObject().put("error", "Invalid folder name"))
        }
        val parentDir = media.resolveRemotePath(parentPath)
        val target = File(parentDir, folderName)
        if (!isPathWithinRootStorage(target)) return forbiddenResponse()
        if (scope.mode == AuthManager.ScopeMode.FOLDER && !isInsideAnyAllowedFolder(scope, target)) {
            return forbiddenResponse()
        }
        if (!target.exists() && !target.mkdirs()) {
            return jsonResponse(Response.Status.INTERNAL_ERROR, JSONObject().put("error", "Failed to create folder"))
        }
        media.invalidateCache(listOf("files:"))
        return jsonResponse(Response.Status.OK, JSONObject().put("message", "OK").put("path", target.absolutePath))
    }

    private fun handleDeleteFile(session: IHTTPSession, scope: AuthManager.AccessScope): Response {
        val body = if (session.method == Method.POST || session.method == Method.DELETE) readJsonBody(session) else JSONObject()
        val targetPath = param(session, "data") ?: body.optString("data", "")
        if (targetPath.isBlank()) {
            return jsonResponse(Response.Status.BAD_REQUEST, JSONObject().put("error", "Missing file path"))
        }
        if (media.isProtectedPath(targetPath)) {
            return forbiddenResponse()
        }
        val file = media.resolveRemotePath(targetPath)
        if (!isFileAllowed(scope, file) || isFolderRootSelf(scope, file)) {
            return forbiddenResponse()
        }
        val ok = if (file.exists()) file.deleteRecursively() else true
        if (!ok) {
            return jsonResponse(Response.Status.INTERNAL_ERROR, JSONObject().put("error", "Delete failed"))
        }
        media.invalidateCache()
        media.scanMedia(listOf(file.absolutePath))
        return jsonResponse(Response.Status.OK, JSONObject().put("success", true))
    }

    private fun handleBatchDelete(session: IHTTPSession, scope: AuthManager.AccessScope): Response {
        val body = readJsonBody(session)
        val arr = body.optJSONArray("paths") ?: return jsonResponse(
            Response.Status.BAD_REQUEST,
            JSONObject().put("error", "No paths selected")
        )
        var deleted = 0
        val failed = JSONArray()
        val scanned = mutableListOf<String>()
        for (i in 0 until arr.length()) {
            val p = arr.optString(i, "")
            if (p.isBlank() || media.isProtectedPath(p)) {
                failed.put(JSONObject().put("path", p).put("error", "Protected path"))
                continue
            }
            val f = media.resolveRemotePath(p)
            if (!isFileAllowed(scope, f) || isFolderRootSelf(scope, f)) {
                failed.put(JSONObject().put("path", p).put("error", "Access denied"))
                continue
            }
            if (!f.exists() || f.deleteRecursively()) {
                deleted++
                scanned.add(f.absolutePath)
            } else {
                failed.put(JSONObject().put("path", p).put("error", "Delete failed"))
            }
        }
        if (deleted > 0) {
            media.invalidateCache()
            media.scanMedia(scanned)
        }
        return jsonResponse(
            Response.Status.OK,
            JSONObject()
                .put("success", failed.length() == 0)
                .put("deleted_count", deleted)
                .put("failed", failed)
        )
    }

    private fun handleRenameFile(session: IHTTPSession, scope: AuthManager.AccessScope): Response {
        val body = if (session.method == Method.POST) readJsonBody(session) else JSONObject()
        val oldPath = param(session, "old_path") ?: body.optString("old_path", "")
        val newName = (param(session, "new_name") ?: body.optString("new_name", "")).trim()
        if (oldPath.isBlank() || newName.isBlank() || newName.contains('/') || newName == "." || newName == "..") {
            return jsonResponse(Response.Status.BAD_REQUEST, JSONObject().put("error", "Invalid file name"))
        }
        if (media.isProtectedPath(oldPath)) {
            return forbiddenResponse()
        }
        val oldFile = media.resolveRemotePath(oldPath)
        val newFile = File(oldFile.parentFile, newName)
        if (!isFileAllowed(scope, oldFile) || isFolderRootSelf(scope, oldFile) || !isPathWithinRootStorage(newFile)) {
            return forbiddenResponse()
        }
        if (scope.mode == AuthManager.ScopeMode.FOLDER && !isInsideAnyAllowedFolder(scope, newFile)) {
            return forbiddenResponse()
        }
        if (scope.mode == AuthManager.ScopeMode.CATEGORIES && classifyFile(newFile) !in scope.categories) {
            return forbiddenResponse()
        }
        if (!oldFile.renameTo(newFile)) {
            return jsonResponse(Response.Status.INTERNAL_ERROR, JSONObject().put("error", "Rename failed"))
        }
        media.invalidateCache()
        media.scanMedia(listOf(oldFile.absolutePath, newFile.absolutePath))
        return jsonResponse(
            Response.Status.OK,
            JSONObject().put("success", true).put("new_path", newFile.absolutePath)
        )
    }

    private fun handleCopyMove(session: IHTTPSession, scope: AuthManager.AccessScope): Response {
        if (scope.mode == AuthManager.ScopeMode.CATEGORIES) return forbiddenResponse()
        val body = readJsonBody(session)
        val arr = body.optJSONArray("paths")
        val targetDirRaw = body.optString("target_dir", "").trim()
        val mode = body.optString("mode", "move")
        if (arr == null || arr.length() == 0 || targetDirRaw.isBlank()) {
            return jsonResponse(Response.Status.BAD_REQUEST, JSONObject().put("error", "Invalid arguments"))
        }
        val destDir = media.resolveRemotePath(targetDirRaw)
        if (!isPathWithinRootStorage(destDir)) return forbiddenResponse()
        if (scope.mode == AuthManager.ScopeMode.FOLDER && !isInsideAnyAllowedFolder(scope, destDir)) {
            return forbiddenResponse()
        }
        destDir.mkdirs()

        var count = 0
        val failed = JSONArray()
        val scanned = mutableListOf<String>()

        for (i in 0 until arr.length()) {
            val srcRaw = arr.optString(i, "")
            if (srcRaw.isBlank() || media.isProtectedPath(srcRaw)) {
                failed.put(JSONObject().put("path", srcRaw).put("error", "Protected path"))
                continue
            }
            val srcFile = media.resolveRemotePath(srcRaw)
            if (!isFileAllowed(scope, srcFile) || isFolderRootSelf(scope, srcFile)) {
                failed.put(JSONObject().put("path", srcRaw).put("error", "Access denied"))
                continue
            }
            val destFile = File(destDir, srcFile.name)
            if (srcFile.absolutePath == destFile.absolutePath) continue

            val ok = runCatching {
                if (mode == "move") {
                    if (srcFile.renameTo(destFile)) true
                    else {
                        srcFile.copyRecursively(destFile, overwrite = true)
                        srcFile.deleteRecursively()
                    }
                } else {
                    srcFile.copyRecursively(destFile, overwrite = true)
                }
            }.getOrDefault(false)

            if (ok) {
                count++
                if (mode == "move") scanned.add(srcFile.absolutePath)
                scanned.add(destFile.absolutePath)
            } else {
                failed.put(JSONObject().put("path", srcRaw).put("error", "Operation failed"))
            }
        }
        if (count > 0) {
            media.invalidateCache()
            media.scanMedia(scanned)
        }
        return jsonResponse(
            Response.Status.OK,
            JSONObject().put("success", failed.length() == 0).put("count", count).put("failed", failed)
        )
    }

    private fun handleCheckExists(session: IHTTPSession, scope: AuthManager.AccessScope): Response {
        val body = readJsonBody(session)
        val arr = body.optJSONArray("paths") ?: return jsonResponse(Response.Status.OK, JSONObject().put("existing", JSONArray()))
        val existing = JSONArray()
        for (i in 0 until arr.length()) {
            val raw = arr.optString(i, "")
            if (raw.startsWith("/")) {
                val f = media.resolveRemotePath(raw)
                if (isPathWithinRootStorage(f) && f.exists()) {
                    if (scope.mode != AuthManager.ScopeMode.FOLDER || isInsideAnyAllowedFolder(scope, f)) {
                        existing.put(raw)
                    }
                }
            }
        }
        return jsonResponse(Response.Status.OK, JSONObject().put("existing", existing))
    }

    private fun handleUpload(session: IHTTPSession, scope: AuthManager.AccessScope): Response {
        val filesMap = HashMap<String, String>()
        session.parseBody(filesMap)

        val tempFilePath = filesMap["file"]
            ?: return jsonResponse(Response.Status.BAD_REQUEST, JSONObject().put("error", "No file part"))

        val origName = (param(session, "file") ?: "upload.bin").replace('\\', '/').substringAfterLast('/')
        val category = param(session, "category") ?: "other"
        val targetDirRaw = param(session, "target_dir") ?: ""
        val relativePath = (param(session, "relative_path") ?: origName).replace('\\', '/')
        val skipExisting = (param(session, "skip_existing") ?: "1") == "1"

        val relParts = relativePath.split('/').filter { it.isNotBlank() && it != "." && it != ".." }
        val relSubpath = if (relParts.isNotEmpty()) relParts.joinToString("/") else origName

        val baseDir: File = when (scope.mode) {
            AuthManager.ScopeMode.FULL -> {
                if (targetDirRaw.startsWith("/")) media.resolveRemotePath(targetDirRaw)
                else File(media.getRootStorageDir(), "Uploads/$category")
            }
            AuthManager.ScopeMode.FOLDER -> {
                if (scope.folderPaths.isEmpty()) return forbiddenResponse()
                val fallbackDir = File(scope.folderPaths.first())
                if (targetDirRaw.startsWith("/")) {
                    val candidate = media.resolveRemotePath(targetDirRaw)
                    if (isInsideAnyAllowedFolder(scope, candidate)) candidate else fallbackDir
                } else {
                    fallbackDir
                }
            }
            AuthManager.ScopeMode.CATEGORIES -> {
                val fileCat = classifyFile(File(origName))
                if (fileCat !in scope.categories) {
                    return forbiddenResponse()
                }
                File(media.getRootStorageDir(), "Uploads/$fileCat")
            }
        }

        val destFile = File(baseDir, relSubpath)
        if (!isPathWithinRootStorage(destFile)) return forbiddenResponse()
        if (scope.mode == AuthManager.ScopeMode.FOLDER && !isInsideAnyAllowedFolder(scope, destFile)) {
            return forbiddenResponse()
        }

        if (skipExisting && destFile.exists()) {
            return jsonResponse(
                Response.Status.OK,
                JSONObject()
                    .put("success", true)
                    .put("skipped", true)
                    .put("filename", origName)
                    .put("phone_path", destFile.absolutePath)
            )
        }

        destFile.parentFile?.mkdirs()
        File(tempFilePath).copyTo(destFile, overwrite = true)

        media.invalidateCache()
        if (param(session, "skip_scan") != "1") {
            media.scanMedia(listOf(destFile.absolutePath))
        }
        return jsonResponse(
            Response.Status.OK,
            JSONObject()
                .put("success", true)
                .put("filename", origName)
                .put("phonedir", (destFile.parent ?: baseDir.absolutePath) + "/")
                .put("phone_path", destFile.absolutePath)
        )
    }

    private fun handleBatchZip(session: IHTTPSession, scope: AuthManager.AccessScope): Response {
        val body = readJsonBody(session)
        val arr = body.optJSONArray("items") ?: return jsonResponse(
            Response.Status.BAD_REQUEST,
            JSONObject().put("error", "No files selected")
        )
        val pairs = mutableListOf<Pair<String, String>>()
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val fp = obj.optString("file_path", "")
            val fn = obj.optString("file_name", "")
            if (fp.isNotBlank()) {
                val f = media.resolveRemotePath(fp)
                if (!isFileAllowed(scope, f)) return forbiddenResponse()
                pairs.add(fp to fn)
            }
        }
        val zipFile = media.createZipFile(pairs)
        val fis = object : FileInputStream(zipFile) {
            override fun close() {
                super.close()
                zipFile.delete()
            }
        }
        val resp = newFixedLengthResponse(Response.Status.OK, "application/zip", fis, zipFile.length())
        resp.addHeader("Content-Disposition", "attachment; filename=\"AndroidFiles.zip\"")
        return resp
    }

    // =================== 文件流式传输 / 文本预览 / 缩略图 ===================

    private fun handleFileStream(session: IHTTPSession, scope: AuthManager.AccessScope, asDownload: Boolean): Response {
        val filePath = param(session, "file_path") ?: return jsonResponse(
            Response.Status.BAD_REQUEST,
            JSONObject().put("error", "Missing file_path")
        )
        val file = media.resolveRemotePath(filePath)
        if (!isFileAllowed(scope, file)) return forbiddenResponse()
        if (!file.exists() || !file.isFile) {
            return jsonResponse(Response.Status.NOT_FOUND, JSONObject().put("error", "File not found"))
        }

        val fileName = param(session, "file_name") ?: file.name
        val mime = media.guessMimeType(fileName)
        val fileLen = file.length()
        val encodedName = URLEncoder.encode(fileName, "UTF-8").replace("+", "%20")
        val disposition = if (asDownload) {
            "attachment; filename=\"$encodedName\"; filename*=UTF-8''$encodedName"
        } else {
            "inline; filename=\"$encodedName\"; filename*=UTF-8''$encodedName"
        }

        val rangeHeader = session.headers["range"]
        if (rangeHeader != null && rangeHeader.startsWith("bytes=")) {
            val rangeSpec = rangeHeader.removePrefix("bytes=").substringBefore(",")
            val parts = rangeSpec.split("-")
            val start = parts.getOrNull(0)?.toLongOrNull() ?: 0L
            val end = (parts.getOrNull(1)?.toLongOrNull() ?: (fileLen - 1)).coerceAtMost(fileLen - 1)
            if (start in 0..end && start < fileLen) {
                val contentLen = end - start + 1
                val fis = FileInputStream(file)
                fis.skip(start)
                val resp = newFixedLengthResponse(Response.Status.PARTIAL_CONTENT, mime, fis, contentLen)
                resp.addHeader("Accept-Ranges", "bytes")
                resp.addHeader("Content-Range", "bytes $start-$end/$fileLen")
                resp.addHeader("Content-Disposition", disposition)
                return resp
            }
        }

        val resp = newFixedLengthResponse(Response.Status.OK, mime, FileInputStream(file), fileLen)
        resp.addHeader("Accept-Ranges", "bytes")
        resp.addHeader("Content-Disposition", disposition)
        return resp
    }

    private fun handleTextPreview(session: IHTTPSession, scope: AuthManager.AccessScope): Response {
        val filePath = param(session, "file_path") ?: return jsonResponse(
            Response.Status.BAD_REQUEST,
            JSONObject().put("error", "Missing file_path")
        )
        val file = media.resolveRemotePath(filePath)
        if (!isFileAllowed(scope, file)) return forbiddenResponse()
        if (!file.exists() || !file.isFile) {
            return jsonResponse(Response.Status.NOT_FOUND, JSONObject().put("error", "File not found"))
        }
        val size = file.length()
        val truncated = size > AndroidMediaProvider.MAX_TEXT_PREVIEW_BYTES
        val toRead = size.coerceAtMost(AndroidMediaProvider.MAX_TEXT_PREVIEW_BYTES.toLong()).toInt()
        val bytes = ByteArray(toRead)
        FileInputStream(file).use { fis ->
            var offset = 0
            while (offset < toRead) {
                val n = fis.read(bytes, offset, toRead - offset)
                if (n <= 0) break
                offset += n
            }
        }
        return jsonResponse(
            Response.Status.OK,
            JSONObject()
                .put("content", String(bytes, Charsets.UTF_8))
                .put("truncated", truncated)
                .put("size", size)
        )
    }

    private fun handleThumbnail(session: IHTTPSession, scope: AuthManager.AccessScope): Response {
        val filePath = param(session, "file_path") ?: return jsonResponse(
            Response.Status.BAD_REQUEST,
            JSONObject().put("error", "Missing file_path")
        )
        val file = media.resolveRemotePath(filePath)
        if (!isFileAllowed(scope, file)) return forbiddenResponse()
        val thumb = media.getOrCreateThumbnail(file)
            ?: return jsonResponse(Response.Status.NOT_FOUND, JSONObject().put("error", "Thumbnail failed"))
        val mime = media.guessMimeType(thumb.name)
        val resp = newFixedLengthResponse(Response.Status.OK, mime, FileInputStream(thumb), thumb.length())
        resp.addHeader("Cache-Control", "public, max-age=86400")
        return resp
    }

    // =================== 工具方法 ===================

    private fun serveAsset(assetPath: String): Response {
        return try {
            val clean = assetPath.trimStart('/').substringBefore('?')
            val stream: InputStream = context.assets.open(clean)
            val bytes = stream.use { it.readBytes() }
            newFixedLengthResponse(Response.Status.OK, media.guessMimeType(clean), bytes.inputStream(), bytes.size.toLong())
        } catch (_: Exception) {
            newFixedLengthResponse(Response.Status.NOT_FOUND, MIME_PLAINTEXT, "Asset not found: $assetPath")
        }
    }

    private fun readJsonBody(session: IHTTPSession): JSONObject {
        val map = HashMap<String, String>()
        runCatching { session.parseBody(map) }
        val raw = map["postData"] ?: return JSONObject()
        return runCatching { JSONObject(raw) }.getOrDefault(JSONObject())
    }

    private fun extractCookie(session: IHTTPSession, name: String): String? {
        val header = session.headers["cookie"] ?: return null
        return header.split(";")
            .map { it.trim() }
            .firstOrNull { it.startsWith("$name=") }
            ?.substringAfter("$name=")
    }

    private fun jsonResponse(status: Response.Status, obj: JSONObject): Response {
        return newFixedLengthResponse(status, "application/json; charset=utf-8", obj.toString())
    }

    private fun rawJsonResponse(json: String): Response {
        return newFixedLengthResponse(Response.Status.OK, "application/json; charset=utf-8", json)
    }

    private fun param(session: IHTTPSession, key: String): String? {
        return session.parameters[key]?.firstOrNull()
    }

    private fun paginateResponse(
        session: IHTTPSession,
        items: List<AndroidMediaProvider.MediaItem>,
        isFileManager: Boolean
    ): Response {
        val json = media.paginateJson(
            items = items,
            pageParam = param(session, "page"),
            pageSizeParam = param(session, "page_size"),
            sortField = param(session, "sort"),
            order = param(session, "order"),
            query = param(session, "q"),
            isFileManager = isFileManager
        )
        return rawJsonResponse(json)
    }
}
