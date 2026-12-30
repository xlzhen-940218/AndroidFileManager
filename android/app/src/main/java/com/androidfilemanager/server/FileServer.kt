package com.androidfilemanager.server

import android.content.Context
import fi.iki.elonen.NanoHTTPD
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.InputStream
import java.net.URLEncoder

class FileServer(
    private val context: Context,
    port: Int = DEFAULT_PORT
) : NanoHTTPD("0.0.0.0", port) {

    companion object {
        const val DEFAULT_PORT = 15001
        private const val COOKIE_NAME = "afm_token"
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
                "/api/auth/request" -> if (method == Method.POST) return handleAuthRequest(clientIp)
                "/api/auth/verify" -> if (method == Method.POST) return handleAuthVerify(session, clientIp)
            }

            // 3. 检查会话 Cookie 授权状态
            val token = extractCookie(session, COOKIE_NAME)
            val authorized = AuthManager.isAuthorized(token)

            if (!authorized) {
                return if (uri == "/" || uri == "/index.html" || uri == "/auth.html") {
                    serveAsset("web/auth.html")
                } else {
                    jsonResponse(
                        Response.Status.UNAUTHORIZED,
                        JSONObject().put("error", "Unauthorized").put("auth_required", true)
                    )
                }
            }

            // 4. 页面路由
            if (uri == "/" || uri == "/index.html") {
                return serveAsset("web/index.html")
            }
            if (uri == "/auth.html") {
                val resp = newFixedLengthResponse(Response.Status.REDIRECT, MIME_PLAINTEXT, "")
                resp.addHeader("Location", "/index.html?id=local")
                return resp
            }

            // 5. 业务 API 路由（与 PC 版 Python/Node.js 100% 兼容）
            when {
                uri == "/api/get_device" -> handleGetDevice()
                uri == "/api/device_info" && method == Method.POST ->
                    jsonResponse(Response.Status.OK, media.getDeviceInfoJson())
                uri.startsWith("/screenshot/") -> handleDevicePlaceholder()
                uri == "/api/storagedir" -> jsonResponse(
                    Response.Status.OK,
                    JSONObject().put("storage_dir", media.getRootStorageDir().absolutePath)
                )
                uri == "/api/get_images" -> paginateResponse(
                    session, media.getMediaList("image", session.parms["refresh"] == "1"), false
                )
                uri == "/api/get_videos" -> paginateResponse(
                    session, media.getMediaList("video", session.parms["refresh"] == "1"), false
                )
                uri == "/api/get_audios" -> paginateResponse(
                    session, media.getMediaList("audio", session.parms["refresh"] == "1"), false
                )
                uri == "/api/get_documents" -> {
                    val docType = session.parms["document_type"] ?: "document"
                    paginateResponse(
                        session, media.getDocuments(docType, session.parms["refresh"] == "1"), false
                    )
                }
                uri == "/api/get_files" -> {
                    val path = session.parms["path"] ?: "/sdcard/"
                    paginateResponse(
                        session, media.getFiles(path, session.parms["refresh"] == "1"), true
                    )
                }
                uri == "/api/mkdir" && method == Method.POST -> handleMkdir(session)
                uri == "/api/delete_file" -> handleDeleteFile(session)
                uri == "/api/batch_delete" && method == Method.POST -> handleBatchDelete(session)
                uri == "/api/rename_file" -> handleRenameFile(session)
                uri == "/api/copy_move" && method == Method.POST -> handleCopyMove(session)
                uri == "/api/check_exists" && method == Method.POST -> handleCheckExists(session)
                uri == "/api/upload" && method == Method.POST -> handleUpload(session)
                uri == "/api/batch_zip" && method == Method.POST -> handleBatchZip(session)
                uri == "/api/file" -> handleFileStream(session, asDownload = (session.parms["download"] ?: "1") == "1")
                uri == "/api/preview" -> handleFileStream(session, asDownload = false)
                uri == "/api/text_preview" -> handleTextPreview(session)
                uri == "/api/thumbnail" -> handleThumbnail(session)
                else -> jsonResponse(Response.Status.NOT_FOUND, JSONObject().put("error", "Not found"))
            }
        } catch (e: Exception) {
            jsonResponse(
                Response.Status.INTERNAL_ERROR,
                JSONObject().put("error", e.message ?: "Internal server error")
            )
        }
    }

    // =================== 授权处理 ===================

    private fun handleAuthStatus(session: IHTTPSession): Response {
        val token = extractCookie(session, COOKIE_NAME)
        val authorized = AuthManager.isAuthorized(token)
        return jsonResponse(
            Response.Status.OK,
            JSONObject()
                .put("authorized", authorized)
                .put("device_name", media.getDisplayDeviceName())
        )
    }

    private fun handleAuthRequest(clientIp: String): Response {
        val pending = AuthManager.generateAuthCode(clientIp)
        NotificationHelper.showAuthCodeNotification(context, pending.code, clientIp)
        return jsonResponse(
            Response.Status.OK,
            JSONObject()
                .put("success", true)
                .put("expires_in", AuthManager.CODE_TTL_MS / 1000L)
        )
    }

    private fun handleAuthVerify(session: IHTTPSession, clientIp: String): Response {
        val body = readJsonBody(session)
        val code = body.optString("code", "").trim()
        val authSession = AuthManager.verifyCode(context, code, clientIp)
            ?: return jsonResponse(
                Response.Status.UNAUTHORIZED,
                JSONObject().put("success", false).put("error", "授权码错误或已过期（有效期 1 分钟）")
            )

        val resp = jsonResponse(
            Response.Status.OK,
            JSONObject().put("success", true).put("message", "授权成功")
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

    private fun handleMkdir(session: IHTTPSession): Response {
        val body = readJsonBody(session)
        val parentPath = body.optString("path", "/sdcard/").trimEnd('/') + "/"
        val folderName = body.optString("name", "").trim()
        if (folderName.isBlank() || folderName.contains('/') || folderName == "." || folderName == "..") {
            return jsonResponse(Response.Status.BAD_REQUEST, JSONObject().put("error", "文件夹名称不合法"))
        }
        val target = File(media.resolveRemotePath(parentPath), folderName)
        if (!target.exists() && !target.mkdirs()) {
            return jsonResponse(Response.Status.INTERNAL_ERROR, JSONObject().put("error", "创建文件夹失败"))
        }
        media.invalidateCache(listOf("files:"))
        return jsonResponse(Response.Status.OK, JSONObject().put("message", "文件夹创建成功").put("path", target.absolutePath))
    }

    private fun handleDeleteFile(session: IHTTPSession): Response {
        val body = if (session.method == Method.POST || session.method == Method.DELETE) readJsonBody(session) else JSONObject()
        val targetPath = session.parms["data"] ?: body.optString("data", "")
        if (targetPath.isBlank()) {
            return jsonResponse(Response.Status.BAD_REQUEST, JSONObject().put("error", "Missing file path"))
        }
        if (media.isProtectedPath(targetPath)) {
            return jsonResponse(Response.Status.FORBIDDEN, JSONObject().put("error", "禁止删除受保护的系统目录"))
        }
        val file = media.resolveRemotePath(targetPath)
        val ok = if (file.exists()) file.deleteRecursively() else true
        if (!ok) {
            return jsonResponse(Response.Status.INTERNAL_ERROR, JSONObject().put("error", "删除失败，请检查存储权限"))
        }
        media.invalidateCache()
        media.scanMedia(listOf(file.absolutePath))
        return jsonResponse(Response.Status.OK, JSONObject().put("success", true).put("message", "删除成功"))
    }

    private fun handleBatchDelete(session: IHTTPSession): Response {
        val body = readJsonBody(session)
        val arr = body.optJSONArray("paths") ?: return jsonResponse(
            Response.Status.BAD_REQUEST,
            JSONObject().put("error", "请选择要删除的文件")
        )
        var deleted = 0
        val failed = JSONArray()
        val scanned = mutableListOf<String>()
        for (i in 0 until arr.length()) {
            val p = arr.optString(i, "")
            if (p.isBlank() || media.isProtectedPath(p)) {
                failed.put(JSONObject().put("path", p).put("error", "受保护路径"))
                continue
            }
            val f = media.resolveRemotePath(p)
            if (!f.exists() || f.deleteRecursively()) {
                deleted++
                scanned.add(f.absolutePath)
            } else {
                failed.put(JSONObject().put("path", p).put("error", "删除失败"))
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

    private fun handleRenameFile(session: IHTTPSession): Response {
        val body = if (session.method == Method.POST) readJsonBody(session) else JSONObject()
        val oldPath = session.parms["old_path"] ?: body.optString("old_path", "")
        val newName = (session.parms["new_name"] ?: body.optString("new_name", "")).trim()
        if (oldPath.isBlank() || newName.isBlank() || newName.contains('/') || newName == "." || newName == "..") {
            return jsonResponse(Response.Status.BAD_REQUEST, JSONObject().put("error", "文件名不合法"))
        }
        if (media.isProtectedPath(oldPath)) {
            return jsonResponse(Response.Status.FORBIDDEN, JSONObject().put("error", "无法重命名受保护的路径"))
        }
        val oldFile = media.resolveRemotePath(oldPath)
        val newFile = File(oldFile.parentFile, newName)
        if (!oldFile.renameTo(newFile)) {
            return jsonResponse(Response.Status.INTERNAL_ERROR, JSONObject().put("error", "重命名失败"))
        }
        media.invalidateCache()
        media.scanMedia(listOf(oldFile.absolutePath, newFile.absolutePath))
        return jsonResponse(
            Response.Status.OK,
            JSONObject().put("success", true).put("message", "重命名成功").put("new_path", newFile.absolutePath)
        )
    }

    private fun handleCopyMove(session: IHTTPSession): Response {
        val body = readJsonBody(session)
        val arr = body.optJSONArray("paths")
        val targetDirRaw = body.optString("target_dir", "").trim()
        val mode = body.optString("mode", "move")
        if (arr == null || arr.length() == 0 || targetDirRaw.isBlank()) {
            return jsonResponse(Response.Status.BAD_REQUEST, JSONObject().put("error", "参数无效"))
        }
        val destDir = media.resolveRemotePath(targetDirRaw).apply { mkdirs() }
        var count = 0
        val failed = JSONArray()
        val scanned = mutableListOf<String>()

        for (i in 0 until arr.length()) {
            val srcRaw = arr.optString(i, "")
            if (srcRaw.isBlank() || media.isProtectedPath(srcRaw)) {
                failed.put(JSONObject().put("path", srcRaw).put("error", "受保护路径"))
                continue
            }
            val srcFile = media.resolveRemotePath(srcRaw)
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
                failed.put(JSONObject().put("path", srcRaw).put("error", "操作失败"))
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

    private fun handleCheckExists(session: IHTTPSession): Response {
        val body = readJsonBody(session)
        val arr = body.optJSONArray("paths") ?: return jsonResponse(Response.Status.OK, JSONObject().put("existing", JSONArray()))
        val existing = JSONArray()
        for (i in 0 until arr.length()) {
            val raw = arr.optString(i, "")
            if (raw.startsWith("/") && media.resolveRemotePath(raw).exists()) {
                existing.put(raw)
            }
        }
        return jsonResponse(Response.Status.OK, JSONObject().put("existing", existing))
    }

    private fun handleUpload(session: IHTTPSession): Response {
        val filesMap = HashMap<String, String>()
        session.parseBody(filesMap)

        val tempFilePath = filesMap["file"]
            ?: return jsonResponse(Response.Status.BAD_REQUEST, JSONObject().put("error", "No file part"))

        val origName = (session.parms["file"] ?: "upload.bin").replace('\\', '/').substringAfterLast('/')
        val category = session.parms["category"] ?: "other"
        val targetDirRaw = session.parms["target_dir"] ?: ""
        val relativePath = (session.parms["relative_path"] ?: origName).replace('\\', '/')
        val skipExisting = (session.parms["skip_existing"] ?: "1") == "1"

        val relParts = relativePath.split('/').filter { it.isNotBlank() && it != "." && it != ".." }
        val relSubpath = if (relParts.isNotEmpty()) relParts.joinToString("/") else origName

        val baseDir = if (targetDirRaw.startsWith("/")) {
            media.resolveRemotePath(targetDirRaw)
        } else {
            File(media.getRootStorageDir(), "PC/$category")
        }
        val destFile = File(baseDir, relSubpath)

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
        if (session.parms["skip_scan"] != "1") {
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

    private fun handleBatchZip(session: IHTTPSession): Response {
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
            if (fp.isNotBlank()) pairs.add(fp to fn)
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

    private fun handleFileStream(session: IHTTPSession, asDownload: Boolean): Response {
        val filePath = session.parms["file_path"] ?: return jsonResponse(
            Response.Status.BAD_REQUEST,
            JSONObject().put("error", "Missing file_path")
        )
        val file = media.resolveRemotePath(filePath)
        if (!file.exists() || !file.isFile) {
            return jsonResponse(Response.Status.NOT_FOUND, JSONObject().put("error", "File not found"))
        }

        val fileName = session.parms["file_name"] ?: file.name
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

    private fun handleTextPreview(session: IHTTPSession): Response {
        val filePath = session.parms["file_path"] ?: return jsonResponse(
            Response.Status.BAD_REQUEST,
            JSONObject().put("error", "Missing file_path")
        )
        val file = media.resolveRemotePath(filePath)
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

    private fun handleThumbnail(session: IHTTPSession): Response {
        val filePath = session.parms["file_path"] ?: return jsonResponse(
            Response.Status.BAD_REQUEST,
            JSONObject().put("error", "Missing file_path")
        )
        val file = media.resolveRemotePath(filePath)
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

    private fun paginateResponse(
        session: IHTTPSession,
        items: List<AndroidMediaProvider.MediaItem>,
        isFileManager: Boolean
    ): Response {
        val json = media.paginateJson(
            items = items,
            pageParam = session.parms["page"],
            pageSizeParam = session.parms["page_size"],
            sortField = session.parms["sort"],
            order = session.parms["order"],
            query = session.parms["q"],
            isFileManager = isFileManager
        )
        return rawJsonResponse(json)
    }
}
