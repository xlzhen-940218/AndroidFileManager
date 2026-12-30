package com.androidfilemanager.server

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.view.ContextThemeWrapper
import androidx.core.content.ContextCompat
import com.androidfilemanager.server.databinding.ActivityMainBinding
import com.google.android.material.button.MaterialButton
import com.google.android.material.chip.Chip
import com.google.android.material.chip.ChipGroup
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import java.io.File
import java.util.Locale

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
            renderPendingCodes()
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
                copyToClipboard("LAN URL", url)
                Toast.makeText(this, getString(R.string.copied_url, url), Toast.LENGTH_SHORT).show()
            }
        }

        val durationMap = mapOf(
            R.id.chip30m to 30,
            R.id.chip60m to 60,
            R.id.chip120m to 120,
            R.id.chip300m to 300,
            R.id.chip720m to 720,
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

        binding.btnEditDefaultScope.setOnClickListener {
            showScopePickerDialog(
                title = getString(R.string.dialog_default_scope_title),
                initialScope = AuthManager.getDefaultScope(this),
                showDuration = false,
                initialDuration = AuthManager.getSessionDurationMinutes(this)
            ) { newScope, _ ->
                AuthManager.setDefaultScope(this, newScope)
                refreshUi()
            }
        }

        binding.btnGenerateScopedCode.setOnClickListener {
            if (!hasStoragePermission()) {
                Toast.makeText(this, getString(R.string.toast_grant_storage_first), Toast.LENGTH_SHORT).show()
                requestStoragePermission()
                return@setOnClickListener
            }
            showScopePickerDialog(
                title = getString(R.string.dialog_create_code_title),
                initialScope = AuthManager.getDefaultScope(this),
                showDuration = true,
                initialDuration = AuthManager.getSessionDurationMinutes(this)
            ) { chosenScope, chosenDuration ->
                val pending = AuthManager.generateAuthCode(
                    context = this,
                    clientIp = "*",
                    scope = chosenScope,
                    durationMinutes = chosenDuration
                )
                copyToClipboard("Auth Code", pending.code)
                Toast.makeText(this, getString(R.string.toast_code_generated, pending.code), Toast.LENGTH_SHORT).show()
                refreshUi()
            }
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

        binding.tvDefaultScope.text = ScopeFormatter.formatScope(this, AuthManager.getDefaultScope(this))

        renderPendingCodes()
        renderActiveSessions()

        val storageOk = hasStoragePermission()
        binding.tvStoragePerm.text = getString(if (storageOk) R.string.perm_storage_granted else R.string.perm_storage_denied)
        binding.btnGrantStorage.isEnabled = !storageOk

        val notifOk = hasNotifPermission()
        binding.tvNotifPerm.text = getString(if (notifOk) R.string.perm_notif_granted else R.string.perm_notif_denied)
        binding.btnGrantNotif.isEnabled = !notifOk
    }

    private fun renderPendingCodes() {
        val list = AuthManager.getActivePendingCodes()
        if (list.isEmpty()) {
            binding.cardAuthCode.visibility = View.GONE
            binding.layoutPendingCodes.removeAllViews()
            return
        }

        binding.cardAuthCode.visibility = View.VISIBLE
        binding.layoutPendingCodes.removeAllViews()
        val now = System.currentTimeMillis()
        val dp = resources.displayMetrics.density

        list.forEachIndexed { index, pending ->
            val leftSec = ((pending.expiresAt - now) / 1000L).coerceAtLeast(0L)
            val mins = leftSec / 60L
            val secs = leftSec % 60L
            val timeStr = String.format(Locale.US, "%d:%02d", mins, secs)

            val itemBox = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding((12 * dp).toInt(), (10 * dp).toInt(), (12 * dp).toInt(), (10 * dp).toInt())
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    if (index > 0) topMargin = (10 * dp).toInt()
                }
            }

            val topRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
            }

            val tvCode = TextView(this).apply {
                text = pending.code
                textSize = 24f
                typeface = Typeface.MONOSPACE
                setTypeface(typeface, Typeface.BOLD)
                letterSpacing = 0.18f
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            }

            val tvCountdown = TextView(this).apply {
                text = getString(R.string.auth_countdown, timeStr)
                textSize = 12.5f
                alpha = 0.8f
            }

            topRow.addView(tvCode)
            topRow.addView(tvCountdown)

            val requesterLabel = if (pending.clientIp == "*") {
                getString(R.string.pending_custom_code_label)
            } else {
                getString(R.string.auth_requester_title, pending.clientIp)
            }
            val tvMeta = TextView(this).apply {
                text = "$requesterLabel · ${ScopeFormatter.formatScope(this@MainActivity, pending.scope)} · ${ScopeFormatter.formatDuration(this@MainActivity, pending.durationMinutes)}"
                textSize = 13f
                alpha = 0.82f
                setPadding(0, (4 * dp).toInt(), 0, (8 * dp).toInt())
            }

            val actionRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
            }

            val btnCopy = MaterialButton(this, null, com.google.android.material.R.attr.materialButtonOutlinedStyle).apply {
                text = getString(R.string.btn_copy_code)
                textSize = 12f
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { marginEnd = (8 * dp).toInt() }
                setOnClickListener {
                    copyToClipboard("Auth Code", pending.code)
                    Toast.makeText(this@MainActivity, getString(R.string.copied_url, pending.code), Toast.LENGTH_SHORT).show()
                }
            }

            val btnScope = MaterialButton(
                ContextThemeWrapper(this, com.google.android.material.R.style.Widget_Material3_Button_TonalButton)
            ).apply {
                text = getString(R.string.btn_edit_scope)
                textSize = 12f
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { marginEnd = (8 * dp).toInt() }
                setOnClickListener {
                    showScopePickerDialog(
                        title = getString(R.string.dialog_edit_code_scope_title, pending.code),
                        initialScope = pending.scope,
                        showDuration = true,
                        initialDuration = pending.durationMinutes
                    ) { newScope, newDur ->
                        AuthManager.updatePendingCode(this@MainActivity, pending.code, newScope, newDur)
                        refreshUi()
                    }
                }
            }

            val btnCancel = MaterialButton(this, null, com.google.android.material.R.attr.materialButtonOutlinedStyle).apply {
                text = getString(R.string.btn_revoke_one)
                textSize = 12f
                setOnClickListener {
                    AuthManager.cancelPendingCode(pending.code)
                    refreshUi()
                }
            }

            actionRow.addView(btnCopy)
            actionRow.addView(btnScope)
            actionRow.addView(btnCancel)

            itemBox.addView(topRow)
            itemBox.addView(tvMeta)
            itemBox.addView(actionRow)
            binding.layoutPendingCodes.addView(itemBox)
        }
    }

    private fun renderActiveSessions() {
        val list = AuthManager.getActiveSessions()
        binding.tvSessionCount.text = getString(R.string.active_sessions, list.size)
        binding.layoutActiveSessions.removeAllViews()
        if (list.isEmpty()) return

        val dp = resources.displayMetrics.density
        list.forEachIndexed { index, session ->
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(0, (8 * dp).toInt(), 0, (8 * dp).toInt())
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    if (index > 0) topMargin = (4 * dp).toInt()
                }
            }

            val tvHeader = TextView(this).apply {
                val rem = ScopeFormatter.formatRemainingSession(this@MainActivity, session.expiresAt)
                text = "${session.clientIp}  ·  $rem"
                textSize = 13.5f
                setTypeface(typeface, Typeface.BOLD)
            }

            val tvScope = TextView(this).apply {
                text = ScopeFormatter.formatScope(this@MainActivity, session.scope)
                textSize = 12.5f
                alpha = 0.78f
                setPadding(0, (2 * dp).toInt(), 0, (6 * dp).toInt())
            }

            val btns = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
            }

            val btnEdit = MaterialButton(
                ContextThemeWrapper(this, com.google.android.material.R.style.Widget_Material3_Button_TonalButton)
            ).apply {
                text = getString(R.string.btn_edit_scope)
                textSize = 12f
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { marginEnd = (8 * dp).toInt() }
                setOnClickListener {
                    showScopePickerDialog(
                        title = getString(R.string.dialog_edit_session_scope_title, session.clientIp),
                        initialScope = session.scope,
                        showDuration = false,
                        initialDuration = 60
                    ) { newScope, _ ->
                        AuthManager.updateSessionScope(this@MainActivity, session.token, newScope)
                        refreshUi()
                    }
                }
            }

            val btnRevoke = MaterialButton(this, null, com.google.android.material.R.attr.materialButtonOutlinedStyle).apply {
                text = getString(R.string.btn_revoke_one)
                textSize = 12f
                setOnClickListener {
                    AuthManager.revokeSession(session.token)
                    refreshUi()
                }
            }

            btns.addView(btnEdit)
            btns.addView(btnRevoke)

            row.addView(tvHeader)
            row.addView(tvScope)
            row.addView(btns)
            binding.layoutActiveSessions.addView(row)
        }
    }

    private fun showScopePickerDialog(
        title: String,
        initialScope: AuthManager.AccessScope,
        showDuration: Boolean,
        initialDuration: Int,
        onConfirm: (AuthManager.AccessScope, Int) -> Unit
    ) {
        val view = LayoutInflater.from(this).inflate(R.layout.dialog_scope_picker, null)

        val modeGroup = view.findViewById<ChipGroup>(R.id.chipGroupScopeMode)
        val catSection = view.findViewById<LinearLayout>(R.id.layoutCategorySection)
        val folderSection = view.findViewById<LinearLayout>(R.id.layoutFolderSection)
        val durSection = view.findViewById<LinearLayout>(R.id.layoutDurationSection)
        val tvSelectedFolder = view.findViewById<TextView>(R.id.tvSelectedFolder)
        val chipGroupSelectedFolders = view.findViewById<ChipGroup>(R.id.chipGroupSelectedFolders)
        val btnBrowseFolder = view.findViewById<MaterialButton>(R.id.btnBrowseFolder)

        val catChips = mapOf(
            "image" to view.findViewById<Chip>(R.id.chipCatImage),
            "video" to view.findViewById<Chip>(R.id.chipCatVideo),
            "audio" to view.findViewById<Chip>(R.id.chipCatAudio),
            "document" to view.findViewById<Chip>(R.id.chipCatDocument),
            "apk" to view.findViewById<Chip>(R.id.chipCatApk),
            "zip" to view.findViewById<Chip>(R.id.chipCatZip)
        )

        val dlgDurGroup = view.findViewById<ChipGroup>(R.id.chipGroupDialogDuration)
        val dlgDurMap = mapOf(
            R.id.dlgChip30m to 30,
            R.id.dlgChip60m to 60,
            R.id.dlgChip120m to 120,
            R.id.dlgChip300m to 300,
            R.id.dlgChip720m to 720,
            R.id.dlgChip1440m to 1440,
            R.id.dlgChipPermanent to 0
        )

        val selectedFolders = LinkedHashSet<String>(initialScope.folderPaths)

        fun refreshSelectedFolderChips() {
            chipGroupSelectedFolders.removeAllViews()
            tvSelectedFolder.visibility = if (selectedFolders.isEmpty()) View.VISIBLE else View.GONE
            selectedFolders.forEach { folderPath ->
                val chip = Chip(this).apply {
                    text = ScopeFormatter.shortenPath(folderPath)
                    isCloseIconVisible = true
                    isCheckable = false
                    setOnCloseIconClickListener {
                        selectedFolders.remove(folderPath)
                        refreshSelectedFolderChips()
                    }
                }
                chipGroupSelectedFolders.addView(chip)
            }
        }
        refreshSelectedFolderChips()

        // 预设初始分类勾选
        val initCats = if (initialScope.categories.isNotEmpty()) initialScope.categories else setOf("image")
        catChips.forEach { (key, chip) -> chip.isChecked = key in initCats }

        // 预设初始模式
        fun updateModeSections(checkedId: Int) {
            catSection.visibility = if (checkedId == R.id.chipModeCategories) View.VISIBLE else View.GONE
            folderSection.visibility = if (checkedId == R.id.chipModeFolder) View.VISIBLE else View.GONE
        }

        val initModeId = when (initialScope.mode) {
            AuthManager.ScopeMode.FULL -> R.id.chipModeFull
            AuthManager.ScopeMode.CATEGORIES -> R.id.chipModeCategories
            AuthManager.ScopeMode.FOLDER -> R.id.chipModeFolder
        }
        modeGroup.check(initModeId)
        updateModeSections(initModeId)

        modeGroup.setOnCheckedStateChangeListener { _, checkedIds ->
            checkedIds.firstOrNull()?.let { updateModeSections(it) }
        }

        // 快捷常用文件夹
        val rootDir = externalStorageRoot()
        val quickMap = mapOf(
            R.id.chipQuickDcim to "DCIM",
            R.id.chipQuickPictures to "Pictures",
            R.id.chipQuickDocuments to "Documents",
            R.id.chipQuickDownload to "Download"
        )
        quickMap.forEach { (chipId, folderName) ->
            view.findViewById<Chip>(chipId).setOnClickListener {
                val target = File(rootDir, folderName)
                if (!target.exists()) target.mkdirs()
                val canonical = runCatching { target.canonicalPath }.getOrDefault(target.absolutePath)
                selectedFolders.add(canonical)
                refreshSelectedFolderChips()
            }
        }

        btnBrowseFolder.setOnClickListener {
            val lastFolder = selectedFolders.lastOrNull()
            val startDir = if (!lastFolder.isNullOrBlank() && File(lastFolder).isDirectory) {
                File(lastFolder).parentFile ?: rootDir
            } else {
                rootDir
            }
            showFolderBrowserDialog(startDir) { pickedDir ->
                val canonical = runCatching { pickedDir.canonicalPath }.getOrDefault(pickedDir.absolutePath)
                selectedFolders.add(canonical)
                refreshSelectedFolderChips()
            }
        }

        if (showDuration) {
            durSection.visibility = View.VISIBLE
            val initDurId = dlgDurMap.entries.firstOrNull { it.value == initialDuration }?.key ?: R.id.dlgChip60m
            dlgDurGroup.check(initDurId)
        }

        MaterialAlertDialogBuilder(this)
            .setTitle(title)
            .setView(view)
            .setNegativeButton(android.R.string.cancel, null)
            .setPositiveButton(android.R.string.ok) { _, _ ->
                val chosenModeId = modeGroup.checkedChipId
                val chosenScope = when (chosenModeId) {
                    R.id.chipModeCategories -> {
                        val picked = catChips.filterValues { it.isChecked }.keys
                        if (picked.isEmpty()) {
                            Toast.makeText(this, getString(R.string.toast_pick_at_least_one_category), Toast.LENGTH_SHORT).show()
                            return@setPositiveButton
                        }
                        AuthManager.AccessScope(AuthManager.ScopeMode.CATEGORIES, categories = picked)
                    }
                    R.id.chipModeFolder -> {
                        val validFolders = selectedFolders.filter { File(it).isDirectory }
                        if (validFolders.isEmpty()) {
                            Toast.makeText(this, getString(R.string.toast_pick_folder_first), Toast.LENGTH_SHORT).show()
                            return@setPositiveButton
                        }
                        AuthManager.AccessScope(AuthManager.ScopeMode.FOLDER, folderPaths = validFolders)
                    }
                    else -> AuthManager.AccessScope(AuthManager.ScopeMode.FULL)
                }
                val chosenDur = if (showDuration) {
                    dlgDurMap[dlgDurGroup.checkedChipId] ?: initialDuration
                } else {
                    initialDuration
                }
                onConfirm(chosenScope, chosenDur)
            }
            .show()
    }

    private fun showFolderBrowserDialog(currentDir: File, onPicked: (File) -> Unit) {
        val rootDir = externalStorageRoot()
        val rootCanonical = runCatching { rootDir.canonicalPath }.getOrDefault(rootDir.absolutePath)
        val curCanonical = runCatching { currentDir.canonicalPath }.getOrDefault(currentDir.absolutePath)
        val canGoUp = curCanonical != rootCanonical && curCanonical.startsWith(rootCanonical)

        val subDirs = currentDir.listFiles()
            ?.filter { it.isDirectory && !it.name.startsWith(".") }
            ?.sortedBy { it.name.lowercase(Locale.ROOT) }
            ?: emptyList()

        val labels = mutableListOf<String>()
        if (canGoUp) labels.add(".. (${getString(R.string.folder_go_up)})")
        subDirs.forEach { labels.add("📁 ${it.name}") }

        val title = ScopeFormatter.shortenPath(curCanonical)
        val builder = MaterialAlertDialogBuilder(this)
            .setTitle(title)
            .setNegativeButton(android.R.string.cancel, null)
            .setPositiveButton(getString(R.string.btn_select_this_folder)) { _, _ ->
                onPicked(currentDir)
            }

        if (labels.isEmpty()) {
            builder.setMessage(getString(R.string.folder_no_subfolders))
        } else {
            builder.setItems(labels.toTypedArray()) { _, which ->
                if (canGoUp && which == 0) {
                    val parent = currentDir.parentFile ?: rootDir
                    showFolderBrowserDialog(parent, onPicked)
                } else {
                    val dirIdx = if (canGoUp) which - 1 else which
                    val nextDir = subDirs.getOrNull(dirIdx) ?: return@setItems
                    showFolderBrowserDialog(nextDir, onPicked)
                }
            }
        }
        builder.show()
    }

    @Suppress("DEPRECATION")
    private fun externalStorageRoot(): File = Environment.getExternalStorageDirectory()

    private fun copyToClipboard(label: String, text: String) {
        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText(label, text))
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
