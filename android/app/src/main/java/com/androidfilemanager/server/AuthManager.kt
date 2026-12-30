package com.androidfilemanager.server

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.SecureRandom
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

object AuthManager {
    private const val PREFS_NAME = "afm_auth_prefs"
    private const val KEY_SESSION_DURATION_MINUTES = "session_duration_minutes"
    private const val KEY_DEFAULT_SCOPE_MODE = "default_scope_mode"
    private const val KEY_DEFAULT_SCOPE_CATEGORIES = "default_scope_categories"
    private const val KEY_DEFAULT_SCOPE_FOLDER = "default_scope_folder"
    private const val KEY_DEFAULT_SCOPE_FOLDERS = "default_scope_folders"
    private const val KEY_DEVICE_HISTORY = "device_scope_history"
    private const val MAX_HISTORY_ENTRIES = 100

    const val CODE_TTL_MS = 5 * 60_000L // 授权码有效期 5 分钟

    val ALL_CATEGORIES = listOf("image", "video", "audio", "document", "apk", "zip")

    enum class ScopeMode {
        FULL,        // 不受任何限制，可访问所有分类与全盘存储
        CATEGORIES,  // 仅允许访问选定的媒体/文件分类
        FOLDER       // 仅允许访问指定的一个或多个文件夹及其子目录
    }

    data class AccessScope(
        val mode: ScopeMode = ScopeMode.FULL,
        val categories: Set<String> = emptySet(),
        val folderPaths: List<String> = emptyList()
    ) {
        fun normalized(): AccessScope {
            return when (mode) {
                ScopeMode.FULL -> AccessScope(ScopeMode.FULL)
                ScopeMode.CATEGORIES -> {
                    val valid = categories.filter { it in ALL_CATEGORIES }.toSet()
                    if (valid.isEmpty()) AccessScope(ScopeMode.FULL)
                    else AccessScope(ScopeMode.CATEGORIES, categories = valid)
                }
                ScopeMode.FOLDER -> {
                    val cleaned = folderPaths
                        .map { it.trim() }
                        .filter { it.isNotBlank() }
                        .map { raw -> runCatching { File(raw).canonicalPath }.getOrDefault(raw) }
                        .distinct()
                        .sorted()
                    if (cleaned.isEmpty()) AccessScope(ScopeMode.FULL)
                    else AccessScope(ScopeMode.FOLDER, folderPaths = cleaned)
                }
            }
        }

        fun toJson(): JSONObject = JSONObject().apply {
            put("mode", mode.name.lowercase(Locale.ROOT))
            put("categories", JSONArray().apply { categories.sorted().forEach { put(it) } })
            put("folders", JSONArray().apply { folderPaths.forEach { put(it) } })
            put("folder", folderPaths.firstOrNull() ?: "")
        }

        companion object {
            fun fromJson(obj: JSONObject?): AccessScope {
                if (obj == null) return AccessScope(ScopeMode.FULL)
                val modeStr = obj.optString("mode", "full").uppercase(Locale.ROOT)
                val mode = runCatching { ScopeMode.valueOf(modeStr) }.getOrDefault(ScopeMode.FULL)
                val cats = mutableSetOf<String>()
                val arr = obj.optJSONArray("categories")
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val c = arr.optString(i, "")
                        if (c.isNotBlank()) cats.add(c)
                    }
                }
                val folders = mutableListOf<String>()
                val foldersArr = obj.optJSONArray("folders")
                if (foldersArr != null) {
                    for (i in 0 until foldersArr.length()) {
                        val f = foldersArr.optString(i, "")
                        if (f.isNotBlank()) folders.add(f)
                    }
                }
                if (folders.isEmpty()) {
                    val legacyFolder = obj.optString("folder", "")
                    if (legacyFolder.isNotBlank()) folders.add(legacyFolder)
                }
                return AccessScope(mode, cats, folders).normalized()
            }
        }
    }

    data class DeviceGrantPreference(
        val deviceKey: String,
        val lastIp: String,
        val scope: AccessScope,
        val durationMinutes: Int,
        val updatedAt: Long
    )

    data class PendingCode(
        val code: String,
        val clientIp: String, // "*" 表示机主手动生成，供任意局域网访客使用
        val deviceId: String, // 浏览器持久设备 ID（可为空）
        val createdAt: Long,
        val expiresAt: Long,
        val scope: AccessScope,
        val durationMinutes: Int
    )

    data class SessionInfo(
        val token: String,
        val clientIp: String,
        val deviceId: String,
        val createdAt: Long,
        val expiresAt: Long, // 0 表示永久（直到服务停止或手动撤销）
        val scope: AccessScope,
        val durationMinutes: Int
    )

    private val random = SecureRandom()
    private val sessions = ConcurrentHashMap<String, SessionInfo>()
    private val pendingCodes = ConcurrentHashMap<String, PendingCode>()
    private val listeners = ConcurrentHashMap.newKeySet<() -> Unit>()

    fun addListener(listener: () -> Unit) {
        listeners.add(listener)
    }

    fun removeListener(listener: () -> Unit) {
        listeners.remove(listener)
    }

    private fun notifyListeners() {
        listeners.forEach { runCatching { it() } }
    }

    /** 读取 App 内设置的默认授权后有效期（分钟），默认 60 分钟；0 表示永久 */
    fun getSessionDurationMinutes(context: Context): Int {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getInt(KEY_SESSION_DURATION_MINUTES, 60)
    }

    fun setSessionDurationMinutes(context: Context, minutes: Int) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putInt(KEY_SESSION_DURATION_MINUTES, minutes).apply()
        notifyListeners()
    }

    /** 读取 App 内设置的默认访问权限范围（用于全新设备首次请求授权码时） */
    fun getDefaultScope(context: Context): AccessScope {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val modeStr = prefs.getString(KEY_DEFAULT_SCOPE_MODE, ScopeMode.FULL.name) ?: ScopeMode.FULL.name
        val mode = runCatching { ScopeMode.valueOf(modeStr) }.getOrDefault(ScopeMode.FULL)
        val cats = prefs.getStringSet(KEY_DEFAULT_SCOPE_CATEGORIES, emptySet())?.toSet() ?: emptySet()
        val folderSet = prefs.getStringSet(KEY_DEFAULT_SCOPE_FOLDERS, null)
        val folders = if (!folderSet.isNullOrEmpty()) {
            folderSet.toList()
        } else {
            val legacy = prefs.getString(KEY_DEFAULT_SCOPE_FOLDER, "") ?: ""
            if (legacy.isNotBlank()) listOf(legacy) else emptyList()
        }
        return AccessScope(mode, cats, folders).normalized()
    }

    fun setDefaultScope(context: Context, scope: AccessScope) {
        val norm = scope.normalized()
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .putString(KEY_DEFAULT_SCOPE_MODE, norm.mode.name)
            .putStringSet(KEY_DEFAULT_SCOPE_CATEGORIES, norm.categories)
            .putStringSet(KEY_DEFAULT_SCOPE_FOLDERS, norm.folderPaths.toSet())
            .putString(KEY_DEFAULT_SCOPE_FOLDER, norm.folderPaths.firstOrNull() ?: "")
            .apply()
        notifyListeners()
    }

    // =================== 按设备持久化分级授权历史 ===================

    private fun loadDeviceHistoryMap(context: Context): MutableMap<String, DeviceGrantPreference> {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_DEVICE_HISTORY, null) ?: return LinkedHashMap()
        val result = LinkedHashMap<String, DeviceGrantPreference>()
        runCatching {
            val root = JSONObject(raw)
            val keys = root.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                val obj = root.optJSONObject(key) ?: continue
                result[key] = DeviceGrantPreference(
                    deviceKey = key,
                    lastIp = obj.optString("last_ip", ""),
                    scope = AccessScope.fromJson(obj.optJSONObject("scope")),
                    durationMinutes = obj.optInt("duration_minutes", 60),
                    updatedAt = obj.optLong("updated_at", 0L)
                )
            }
        }
        return result
    }

    private fun saveDeviceHistoryMap(context: Context, map: Map<String, DeviceGrantPreference>) {
        val trimmed = map.values
            .sortedByDescending { it.updatedAt }
            .take(MAX_HISTORY_ENTRIES)
        val root = JSONObject()
        trimmed.forEach { entry ->
            root.put(
                entry.deviceKey,
                JSONObject().apply {
                    put("last_ip", entry.lastIp)
                    put("scope", entry.scope.normalized().toJson())
                    put("duration_minutes", entry.durationMinutes)
                    put("updated_at", entry.updatedAt)
                }
            )
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_DEVICE_HISTORY, root.toString())
            .apply()
    }

    /** 查找某台设备上次授权的分级权限与时长（优先按 deviceId，其次按 clientIp 兜底） */
    @Synchronized
    fun getRememberedDevicePreference(
        context: Context,
        clientIp: String,
        deviceId: String? = null
    ): DeviceGrantPreference? {
        val map = loadDeviceHistoryMap(context)
        if (!deviceId.isNullOrBlank()) {
            map[deviceId]?.let { return it }
        }
        if (clientIp.isNotBlank() && clientIp != "*") {
            map[clientIp]?.let { return it }
            map.values
                .filter { it.lastIp == clientIp }
                .maxByOrNull { it.updatedAt }
                ?.let { return it }
        }
        return null
    }

    /** 记录某台设备的分级授权配置，供下次请求授权码时自动默认选中 */
    @Synchronized
    fun rememberDevicePreference(
        context: Context,
        clientIp: String,
        deviceId: String?,
        scope: AccessScope,
        durationMinutes: Int
    ) {
        val key = when {
            !deviceId.isNullOrBlank() -> deviceId.trim()
            clientIp.isNotBlank() && clientIp != "*" -> clientIp.trim()
            else -> return
        }
        val map = loadDeviceHistoryMap(context)
        map[key] = DeviceGrantPreference(
            deviceKey = key,
            lastIp = if (clientIp != "*") clientIp else (map[key]?.lastIp ?: ""),
            scope = scope.normalized(),
            durationMinutes = durationMinutes,
            updatedAt = System.currentTimeMillis()
        )
        saveDeviceHistoryMap(context, map)
    }

    private fun purgeExpiredPending() {
        val now = System.currentTimeMillis()
        val expired = pendingCodes.values.filter { now > it.expiresAt }.map { it.code }
        if (expired.isNotEmpty()) {
            expired.forEach { pendingCodes.remove(it) }
        }
    }

    private fun purgeExpiredSessions() {
        val now = System.currentTimeMillis()
        val expired = sessions.values.filter { it.expiresAt > 0L && now > it.expiresAt }.map { it.token }
        if (expired.isNotEmpty()) {
            expired.forEach { sessions.remove(it) }
        }
    }

    /**
     * 为局域网请求设备生成 6 位授权码（5 分钟有效）：
     * 若该设备曾被授权过，自动默认沿用上次的分级权限范围与有效期；否则使用 App 全局默认配置。
     */
    @Synchronized
    fun generateAuthCodeForDevice(
        context: Context,
        clientIp: String,
        deviceId: String? = null
    ): PendingCode {
        val remembered = getRememberedDevicePreference(context, clientIp, deviceId)
        val initialScope = remembered?.scope ?: getDefaultScope(context)
        val initialDuration = remembered?.durationMinutes ?: getSessionDurationMinutes(context)
        return generateAuthCode(
            context = context,
            clientIp = clientIp,
            deviceId = deviceId ?: "",
            scope = initialScope,
            durationMinutes = initialDuration
        )
    }

    /** 生成新的 6 位数字授权码（5 分钟有效），支持多授权码并存 */
    @Synchronized
    fun generateAuthCode(
        context: Context,
        clientIp: String,
        deviceId: String = "",
        scope: AccessScope = getDefaultScope(context),
        durationMinutes: Int = getSessionDurationMinutes(context)
    ): PendingCode {
        purgeExpiredPending()
        var code: String
        do {
            code = String.format(Locale.US, "%06d", random.nextInt(1_000_000))
        } while (pendingCodes.containsKey(code))

        val now = System.currentTimeMillis()
        val pending = PendingCode(
            code = code,
            clientIp = clientIp,
            deviceId = deviceId,
            createdAt = now,
            expiresAt = now + CODE_TTL_MS,
            scope = scope.normalized(),
            durationMinutes = durationMinutes
        )
        pendingCodes[code] = pending
        notifyListeners()
        return pending
    }

    fun getActivePendingCodes(): List<PendingCode> {
        purgeExpiredPending()
        return pendingCodes.values.sortedByDescending { it.createdAt }
    }

    @Synchronized
    fun updatePendingCode(
        context: Context,
        code: String,
        newScope: AccessScope,
        newDurationMinutes: Int
    ): Boolean {
        val existing = pendingCodes[code] ?: return false
        val normalized = newScope.normalized()
        pendingCodes[code] = existing.copy(
            scope = normalized,
            durationMinutes = newDurationMinutes
        )
        if (existing.clientIp != "*" || existing.deviceId.isNotBlank()) {
            rememberDevicePreference(context, existing.clientIp, existing.deviceId, normalized, newDurationMinutes)
        }
        notifyListeners()
        return true
    }

    @Synchronized
    fun cancelPendingCode(code: String) {
        if (pendingCodes.remove(code) != null) {
            notifyListeners()
        }
    }

    /** 验证 6 位授权码并签发带有分级访问范围的会话 Token，同时持久化该设备的分级授权记录 */
    @Synchronized
    fun verifyCode(
        context: Context,
        inputCode: String,
        clientIp: String,
        deviceId: String = ""
    ): SessionInfo? {
        purgeExpiredPending()
        val trimmed = inputCode.trim()
        val pending = pendingCodes[trimmed] ?: return null
        if (System.currentTimeMillis() > pending.expiresAt) {
            pendingCodes.remove(trimmed)
            notifyListeners()
            return null
        }

        pendingCodes.remove(trimmed)

        val now = System.currentTimeMillis()
        val durationMin = pending.durationMinutes
        val expiresAt = if (durationMin <= 0) 0L else now + durationMin * 60_000L
        val token = UUID.randomUUID().toString().replace("-", "") +
            UUID.randomUUID().toString().replace("-", "").take(16)
        val effectiveDeviceId = deviceId.ifBlank { pending.deviceId }
        val normalizedScope = pending.scope.normalized()

        val session = SessionInfo(
            token = token,
            clientIp = clientIp,
            deviceId = effectiveDeviceId,
            createdAt = now,
            expiresAt = expiresAt,
            scope = normalizedScope,
            durationMinutes = durationMin
        )
        sessions[token] = session

        rememberDevicePreference(context, clientIp, effectiveDeviceId, normalizedScope, durationMin)

        notifyListeners()
        return session
    }

    fun getSession(token: String?): SessionInfo? {
        if (token.isNullOrBlank()) return null
        val session = sessions[token] ?: return null
        if (session.expiresAt > 0L && System.currentTimeMillis() > session.expiresAt) {
            sessions.remove(token)
            notifyListeners()
            return null
        }
        return session
    }

    fun isAuthorized(token: String?): Boolean = getSession(token) != null

    fun getActiveSessions(): List<SessionInfo> {
        purgeExpiredSessions()
        return sessions.values.sortedByDescending { it.createdAt }
    }

    fun getActiveSessionCount(): Int = getActiveSessions().size

    @Synchronized
    fun updateSessionScope(context: Context, token: String, newScope: AccessScope): Boolean {
        val existing = sessions[token] ?: return false
        val normalized = newScope.normalized()
        sessions[token] = existing.copy(scope = normalized)
        rememberDevicePreference(context, existing.clientIp, existing.deviceId, normalized, existing.durationMinutes)
        notifyListeners()
        return true
    }

    @Synchronized
    fun revokeSession(token: String) {
        if (sessions.remove(token) != null) {
            notifyListeners()
        }
    }

    @Synchronized
    fun revokeAllSessions() {
        sessions.clear()
        pendingCodes.clear()
        notifyListeners()
    }
}
