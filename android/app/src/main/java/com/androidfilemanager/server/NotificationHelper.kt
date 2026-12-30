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
                context.getString(R.string.channel_server_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = context.getString(R.string.channel_server_desc)
            }

            val authChannel = NotificationChannel(
                CHANNEL_AUTH,
                context.getString(R.string.channel_auth_name),
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = context.getString(R.string.channel_auth_desc)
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
            .setContentTitle(context.getString(R.string.notif_server_title))
            .setContentText(context.getString(R.string.notif_server_text, url))
            .setOngoing(true)
            .setContentIntent(pendingIntent)
            .build()
    }

    /** 在通知栏高优先级弹出 6 位授权码（有效期 5 分钟），点击可进入 App 调整权限范围 */
    fun showAuthCodeNotification(context: Context, code: String, clientIp: String, scopeSummary: String) {
        ensureChannels(context)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            1,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(context, CHANNEL_AUTH)
            .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
            .setContentTitle(context.getString(R.string.notif_auth_title, code))
            .setContentText(context.getString(R.string.notif_auth_text, clientIp))
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .bigText(context.getString(R.string.notif_auth_big_text, clientIp, code, scopeSummary))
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
