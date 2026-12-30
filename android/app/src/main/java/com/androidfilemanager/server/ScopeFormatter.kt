package com.androidfilemanager.server

import android.content.Context
import android.os.Environment

object ScopeFormatter {
    fun formatScope(context: Context, scope: AuthManager.AccessScope): String {
        return when (scope.mode) {
            AuthManager.ScopeMode.FULL -> context.getString(R.string.scope_full_short)
            AuthManager.ScopeMode.CATEGORIES -> {
                val names = AuthManager.ALL_CATEGORIES
                    .filter { it in scope.categories }
                    .map { categoryLabel(context, it) }
                context.getString(R.string.scope_categories_summary, names.joinToString(", "))
            }
            AuthManager.ScopeMode.FOLDER -> {
                val shortPaths = scope.folderPaths.map { shortenPath(it) }
                context.getString(R.string.scope_folder_summary, shortPaths.joinToString(", "))
            }
        }
    }

    fun categoryLabel(context: Context, category: String): String {
        return when (category) {
            "image" -> context.getString(R.string.cat_image)
            "video" -> context.getString(R.string.cat_video)
            "audio" -> context.getString(R.string.cat_audio)
            "document" -> context.getString(R.string.cat_document)
            "apk" -> context.getString(R.string.cat_apk)
            "zip" -> context.getString(R.string.cat_zip)
            else -> category
        }
    }

    fun formatDuration(context: Context, minutes: Int): String {
        return when (minutes) {
            30 -> context.getString(R.string.dur_30m)
            60 -> context.getString(R.string.dur_60m)
            120 -> context.getString(R.string.dur_120m)
            300 -> context.getString(R.string.dur_300m)
            720 -> context.getString(R.string.dur_720m)
            1440 -> context.getString(R.string.dur_1440m)
            0 -> context.getString(R.string.dur_permanent)
            else -> context.getString(R.string.dur_custom_min, minutes)
        }
    }

    fun formatRemainingSession(context: Context, expiresAt: Long): String {
        if (expiresAt <= 0L) return context.getString(R.string.dur_permanent_short)
        val leftMin = ((expiresAt - System.currentTimeMillis()) / 60_000L).coerceAtLeast(1L)
        return if (leftMin >= 60L) {
            val h = leftMin / 60L
            val m = leftMin % 60L
            if (m == 0L) context.getString(R.string.remaining_hours, h)
            else context.getString(R.string.remaining_hours_mins, h, m)
        } else {
            context.getString(R.string.remaining_mins, leftMin)
        }
    }

    @Suppress("DEPRECATION")
    fun shortenPath(path: String): String {
        val root = runCatching { Environment.getExternalStorageDirectory().canonicalPath }
            .getOrDefault("/storage/emulated/0")
        return when {
            path == root || path == "$root/" -> "/"
            path.startsWith("$root/") -> "/" + path.removePrefix("$root/")
            else -> path
        }
    }
}
