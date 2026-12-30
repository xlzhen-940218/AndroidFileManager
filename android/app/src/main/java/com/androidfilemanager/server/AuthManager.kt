package com.androidfilemanager.server

import android.content.Context
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

object AuthManager {
    private const val PREFS_NAME = "afm_auth_prefs"
    private const val KEY_SESSION_DURATION_MINUTES = "session_duration_minutes"
    const val CODE_TTL_MS = 60_000L // 授权码有效期 1 分钟

    data class PendingCode(
        val code: String,
        val clientIp: String,
        val expiresAt: Long
    )

    data class SessionInfo(
        val token: String,
        val clientIp: String,
        val createdAt: Long,
        val expiresAt: Long // 0 表示本次服务运行期间永久有效
    )

    private val random = SecureRandom()
    private val sessions = ConcurrentHashMap<String, SessionInfo>()
    @Volatile
    private var currentPending: PendingCode? = null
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

    /** 读取 App 内设置的授权后有效期（分钟），默认 60 分钟；0 表示永久 */
    fun getSessionDurationMinutes(context: Context): Int {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getInt(KEY_SESSION_DURATION_MINUTES, 60)
    }

    fun setSessionDurationMinutes(context: Context, minutes: Int) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putInt(KEY_SESSION_DURATION_MINUTES, minutes).apply()
        notifyListeners()
    }

    /** 生成新的 6 位数字授权码（1 分钟有效） */
    @Synchronized
    fun generateAuthCode(clientIp: String): PendingCode {
        val code = String.format("%06d", random.nextInt(1_000_000))
        val pending = PendingCode(
            code = code,
            clientIp = clientIp,
            expiresAt = System.currentTimeMillis() + CODE_TTL_MS
        )
        currentPending = pending
        notifyListeners()
        return pending
    }

    fun getActivePendingCode(): PendingCode? {
        val p = currentPending ?: return null
        if (System.currentTimeMillis() > p.expiresAt) {
            currentPending = null
            return null
        }
        return p
    }

    /** 验证 6 位授权码并签发会话 Token */
    @Synchronized
    fun verifyCode(context: Context, inputCode: String, clientIp: String): SessionInfo? {
        val p = getActivePendingCode() ?: return null
        if (p.code != inputCode.trim()) return null

        // 一次性消费授权码
        currentPending = null

        val durationMin = getSessionDurationMinutes(context)
        val now = System.currentTimeMillis()
        val expiresAt = if (durationMin <= 0) 0L else now + durationMin * 60_000L
        val token = UUID.randomUUID().toString().replace("-", "") +
            UUID.randomUUID().toString().replace("-", "").take(16)

        val session = SessionInfo(
            token = token,
            clientIp = clientIp,
            createdAt = now,
            expiresAt = expiresAt
        )
        sessions[token] = session
        notifyListeners()
        return session
    }

    fun isAuthorized(token: String?): Boolean {
        if (token.isNullOrBlank()) return false
        val session = sessions[token] ?: return false
        if (session.expiresAt > 0L && System.currentTimeMillis() > session.expiresAt) {
            sessions.remove(token)
            notifyListeners()
            return false
        }
        return true
    }

    fun getActiveSessionCount(): Int {
        val now = System.currentTimeMillis()
        val expired = sessions.values.filter { it.expiresAt > 0L && now > it.expiresAt }.map { it.token }
        expired.forEach { sessions.remove(it) }
        return sessions.size
    }

    fun revokeAllSessions() {
        sessions.clear()
        currentPending = null
        notifyListeners()
    }
}
