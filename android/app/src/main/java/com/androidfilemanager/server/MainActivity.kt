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
                    Toast.makeText(this, getString(R.string.toast_grant_storage_first), Toast.LENGTH_SHORT).show()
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
                Toast.makeText(this, getString(R.string.copied_url, url), Toast.LENGTH_SHORT).show()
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
            Toast.makeText(this, getString(R.string.revoked_all_toast), Toast.LENGTH_SHORT).show()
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
            binding.tvServerStatus.text = getString(R.string.server_running)
            binding.tvServerUrl.text = url
            binding.btnCopyUrl.isEnabled = true
        } else {
            binding.tvServerStatus.text = getString(R.string.server_stopped)
            binding.tvServerUrl.text = getString(R.string.server_hint_start)
            binding.btnCopyUrl.isEnabled = false
        }

        binding.tvSessionCount.text = getString(R.string.active_sessions, AuthManager.getActiveSessionCount())
        updateAuthCodeCard()

        val storageOk = hasStoragePermission()
        binding.tvStoragePerm.text = getString(if (storageOk) R.string.perm_storage_granted else R.string.perm_storage_denied)
        binding.btnGrantStorage.isEnabled = !storageOk

        val notifOk = hasNotifPermission()
        binding.tvNotifPerm.text = getString(if (notifOk) R.string.perm_notif_granted else R.string.perm_notif_denied)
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
        binding.tvAuthRequester.text = getString(R.string.auth_requester_title, pending.clientIp)
        binding.tvAuthCodeValue.text = pending.code
        binding.tvAuthCountdown.text = getString(R.string.auth_countdown, leftSec)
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
