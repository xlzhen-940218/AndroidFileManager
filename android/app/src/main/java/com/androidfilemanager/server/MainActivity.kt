package com.androidfilemanager.server

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.View
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.androidfilemanager.server.databinding.ActivityMainBinding

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private val handler = Handler(Looper.getMainLooper())
    private var suppressSwitchCallback = false

    private val notifPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { refreshUi() }

    private val legacyStorageLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { refreshUi() }

    private val authListener: () -> Unit = {
        runOnUiThread { refreshUi() }
    }

    private val countdownRunnable = object : Runnable {
        override fun run() {
            updateAuthCodeCard()
            handler.postDelayed(this, 1000L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        NotificationHelper.ensureChannels(this)
        setupControls()
        AuthManager.addListener(authListener)
    }

    override fun onResume() {
        super.onResume()
        refreshUi()
        handler.post(countdownRunnable)
    }

    override fun onPause() {
        super.onPause()
        handler.removeCallbacks(countdownRunnable)
    }

    override fun onDestroy() {
        AuthManager.removeListener(authListener)
        super.onDestroy()
    }

    private fun setupControls() {
        binding.switchServer.setOnCheckedChangeListener { _, isChecked ->
            if (suppressSwitchCallback) return@setOnCheckedChangeListener
            if (isChecked) {
                if (!hasStoragePermission()) {
                    Toast.makeText(this, "请先授予文件访问权限", Toast.LENGTH_SHORT).show()
                    requestStoragePermission()
                    suppressSwitchCallback = true
                    binding.switchServer.isChecked = false
                    suppressSwitchCallback = false
                    return@setOnCheckedChangeListener
                }
                FileServerService.start(this)
                handler.postDelayed({ refreshUi() }, 300L)
            } else {
                FileServerService.stop(this)
                handler.postDelayed({ refreshUi() }, 250L)
            }
        }

        binding.btnCopyUrl.setOnClickListener {
            val url = FileServerService.serverUrl
            if (url.isNotBlank()) {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("LAN URL", url))
                Toast.makeText(this, "已复制: $url", Toast.LENGTH_SHORT).show()
            }
        }

        val durationMap = mapOf(
            R.id.chip15m to 15,
            R.id.chip30m to 30,
            R.id.chip60m to 60,
            R.id.chip180m to 180,
            R.id.chip1440m to 1440,
            R.id.chipPermanent to 0
        )

        val savedDuration = AuthManager.getSessionDurationMinutes(this)
        val initialChipId = durationMap.entries.firstOrNull { it.value == savedDuration }?.key ?: R.id.chip60m
        binding.chipGroupDuration.check(initialChipId)

        binding.chipGroupDuration.setOnCheckedStateChangeListener { _, checkedIds ->
            val checkedId = checkedIds.firstOrNull() ?: return@setOnCheckedStateChangeListener
            val mins = durationMap[checkedId] ?: 60
            AuthManager.setSessionDurationMinutes(this, mins)
        }

        binding.btnRevokeAll.setOnClickListener {
            AuthManager.revokeAllSessions()
            Toast.makeText(this, "已撤销全部局域网授权会话", Toast.LENGTH_SHORT).show()
            refreshUi()
        }

        binding.btnGrantStorage.setOnClickListener { requestStoragePermission() }
        binding.btnGrantNotif.setOnClickListener { requestNotifPermission() }
    }

    private fun refreshUi() {
        val running = FileServerService.isRunning
        suppressSwitchCallback = true
        binding.switchServer.isChecked = running
        suppressSwitchCallback = false

        if (running) {
            val url = FileServerService.serverUrl.ifBlank {
                "http://${FileServerService.getLanIpAddress()}:${FileServerService.activePort}"
            }
            binding.tvServerStatus.text = "服务运行中（局域网可访问）"
            binding.tvServerUrl.text = url
            binding.btnCopyUrl.isEnabled = true
        } else {
            binding.tvServerStatus.text = "服务已停止"
            binding.tvServerUrl.text = "点击右侧开关启动局域网访问"
            binding.btnCopyUrl.isEnabled = false
        }

        binding.tvSessionCount.text = "当前已授权会话：${AuthManager.getActiveSessionCount()}"
        updateAuthCodeCard()

        val storageOk = hasStoragePermission()
        binding.tvStoragePerm.text = if (storageOk) "所有文件访问权限：已授权" else "所有文件访问权限：未授权"
        binding.btnGrantStorage.isEnabled = !storageOk

        val notifOk = hasNotifPermission()
        binding.tvNotifPerm.text = if (notifOk) "通知权限（弹出授权码）：已授权" else "通知权限（弹出授权码）：未授权"
        binding.btnGrantNotif.isEnabled = !notifOk
    }

    private fun updateAuthCodeCard() {
        val pending = AuthManager.getActivePendingCode()
        if (pending == null) {
            binding.cardAuthCode.visibility = View.GONE
            return
        }
        val leftSec = ((pending.expiresAt - System.currentTimeMillis()) / 1000L).coerceAtLeast(0L)
        binding.cardAuthCode.visibility = View.VISIBLE
        binding.tvAuthRequester.text = "来自 ${pending.clientIp} 的局域网授权请求"
        binding.tvAuthCodeValue.text = pending.code
        binding.tvAuthCountdown.text = "有效期剩余 $leftSec 秒"
    }

    private fun hasStoragePermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Environment.isExternalStorageManager()
        } else {
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.READ_EXTERNAL_STORAGE
            ) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun requestStoragePermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            runCatching {
                val intent = Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION).apply {
                    data = Uri.parse("package:$packageName")
                }
                startActivity(intent)
            }.onFailure {
                startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION))
            }
        } else {
            legacyStorageLauncher.launch(
                arrayOf(
                    Manifest.permission.READ_EXTERNAL_STORAGE,
                    Manifest.permission.WRITE_EXTERNAL_STORAGE
                )
            )
        }
    }

    private fun hasNotifPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    private fun requestNotifPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }
}
