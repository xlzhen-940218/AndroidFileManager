package com.androidfilemanager.server

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import fi.iki.elonen.NanoHTTPD
import java.io.IOException
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.ServerSocket

class FileServerService : Service() {

    companion object {
        const val ACTION_START = "com.androidfilemanager.server.START"
        const val ACTION_STOP = "com.androidfilemanager.server.STOP"

        @Volatile
        var isRunning: Boolean = false
            private set

        @Volatile
        var serverUrl: String = ""
            private set

        @Volatile
        var activePort: Int = FileServer.DEFAULT_PORT
            private set

        private fun findAvailablePort(startPort: Int = FileServer.DEFAULT_PORT, maxAttempts: Int = 200): Int {
            var port = startPort
            repeat(maxAttempts) {
                if (port > 65535) return startPort
                try {
                    ServerSocket(port).use { return port }
                } catch (_: IOException) {
                    port++
                }
            }
            return startPort
        }

        fun getLanIpAddress(): String {
            runCatching {
                val interfaces = NetworkInterface.getNetworkInterfaces()
                while (interfaces.hasMoreElements()) {
                    val iface = interfaces.nextElement()
                    if (!iface.isUp || iface.isLoopback) continue
                    val addrs = iface.inetAddresses
                    while (addrs.hasMoreElements()) {
                        val addr = addrs.nextElement()
                        if (addr is Inet4Address && !addr.isLoopbackAddress) {
                            return addr.hostAddress ?: continue
                        }
                    }
                }
            }
            return "127.0.0.1"
        }

        fun start(context: Context) {
            val intent = Intent(context, FileServerService::class.java).apply { action = ACTION_START }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, FileServerService::class.java).apply { action = ACTION_STOP }
            context.startService(intent)
        }
    }

    private var server: FileServer? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopServer()
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
            else -> {
                startServer()
                return START_STICKY
            }
        }
    }

    private fun startServer() {
        val ip = getLanIpAddress()
        if (server == null) {
            var port = findAvailablePort(FileServer.DEFAULT_PORT)
            var started: FileServer? = null
            repeat(50) {
                if (started != null || port > 65535) return@repeat
                try {
                    val candidate = FileServer(applicationContext, port)
                    candidate.start(NanoHTTPD.SOCKET_READ_TIMEOUT, false)
                    started = candidate
                    activePort = port
                } catch (_: IOException) {
                    port++
                }
            }
            server = started
        }

        val url = "http://$ip:$activePort"
        serverUrl = url

        val notification = NotificationHelper.buildServiceNotification(this, url)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NotificationHelper.NOTIF_ID_SERVER,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            )
        } else {
            startForeground(NotificationHelper.NOTIF_ID_SERVER, notification)
        }

        isRunning = server != null
    }

    private fun stopServer() {
        runCatching { server?.stop() }
        server = null
        isRunning = false
        serverUrl = ""
    }

    override fun onDestroy() {
        stopServer()
        super.onDestroy()
    }
}
