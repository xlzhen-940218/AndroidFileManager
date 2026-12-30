package com.androidfilemanager.server

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

object NotificationHelper {
    const val CHANNEL_SERVER = "afm_server_channel"
    const val CHANNEL_AUTH = "afm_auth_channel"
    const val NOTIF_ID_SERVER = 1001
    const val NOTIF_ID_AUTH = 1002

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

            val serverChannel = NotificationChannel(
                CHANNEL_SERVER,
                "文件管理服务状态",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "保持局域网文件管理服务在后台运行"
            }

            val authChannel = NotificationChannel(
                CHANNEL_AUTH,
                "局域网访问授权码",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "有设备请求访问文件管理器时弹出 6 位授权码"
                enableVibration(true)
            }

            nm.createNotificationChannel(serverChannel)
            nm.createNotificationChannel(authChannel)
        }
    }

    fun buildServiceNotification(context: Context, url: String): Notification {
        ensureChannels(context)
        val openIntent = Intent(context, MainActivity::class.java)
        val pendingIntent = PendingIntent.getActivity(
            context,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(context, CHANNEL_SERVER)
            .setSmallIcon(android.R.drawable.stat_sys_upload_done)
            .setContentTitle("Android 文件管理器运行中")
            .setContentText("局域网访问地址: $url")
            .setOngoing(true)
            .setContentIntent(pendingIntent)
            .build()
    }

    /** 在通知栏高优先级弹出 6 位授权码（有效期 1 分钟） */
    fun showAuthCodeNotification(context: Context, code: String, clientIp: String) {
        ensureChannels(context)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        val openIntent = Intent(context, MainActivity::class.java)
        val pendingIntent = PendingIntent.getActivity(
            context,
            1,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(context, CHANNEL_AUTH)
            .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
            .setContentTitle("访问授权码：$code")
            .setContentText("来自 $clientIp 的局域网访问请求（1 分钟内有效）")
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .bigText("设备 $clientIp 正在请求访问您的手机文件。\n\n授权码：$code\n有效期：1 分钟（请勿泄露给陌生人）")
            )
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setTimeoutAfter(AuthManager.CODE_TTL_MS)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        runCatching {
            NotificationManagerCompat.from(context).notify(NOTIF_ID_AUTH, notification)
        }
    }
}
