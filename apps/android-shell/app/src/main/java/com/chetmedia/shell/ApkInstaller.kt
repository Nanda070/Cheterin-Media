package com.chetmedia.shell

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors

/**
 * Download APK from HTTPS (public Releases) and hand off to the system installer.
 * When [UpdateInfo.sha256] is present, the file is verified before install.
 */
object ApkInstaller {
    private const val TAG = "ChetMediaUpdate"
    private val io = Executors.newSingleThreadExecutor()

    fun downloadAndInstall(activity: Activity, info: UpdateInfo, onError: (String) -> Unit) {
        downloadAndInstall(activity, info.apkUrl, info.sha256, onError)
    }

    fun downloadAndInstall(
        activity: Activity,
        apkUrl: String,
        expectedSha256: String? = null,
        onError: (String) -> Unit,
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (!activity.packageManager.canRequestPackageInstalls()) {
                try {
                    val intent =
                        Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:${activity.packageName}"),
                        )
                    activity.startActivity(intent)
                } catch (e: Exception) {
                    Log.w(TAG, "Cannot open unknown-sources settings: ${e.message}")
                }
                onError(activity.getString(R.string.update_need_unknown_sources))
                return
            }
        }

        io.execute {
            try {
                val file = downloadToCache(activity, apkUrl)
                val expected = expectedSha256?.trim()?.lowercase().orEmpty()
                if (expected.isNotEmpty()) {
                    val actual = sha256Hex(file)
                    if (!actual.equals(expected, ignoreCase = true)) {
                        Log.w(TAG, "APK sha256 mismatch (expected=$expected actual=$actual)")
                        file.delete()
                        activity.runOnUiThread {
                            onError(activity.getString(R.string.update_hash_mismatch))
                        }
                        return@execute
                    }
                }
                activity.runOnUiThread {
                    try {
                        installApk(activity, file)
                    } catch (e: Exception) {
                        Log.w(TAG, "Install intent failed: ${e.message}")
                        onError(activity.getString(R.string.update_install_failed))
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "Download failed: ${e.message}")
                activity.runOnUiThread {
                    onError(activity.getString(R.string.update_download_failed))
                }
            }
        }
    }

    private fun downloadToCache(activity: Activity, apkUrl: String): File {
        val dir = File(activity.cacheDir, "updates").apply { mkdirs() }
        val out = File(dir, "chetmedia-update.apk")
        if (out.exists()) out.delete()

        val conn = (URL(apkUrl).openConnection() as HttpURLConnection).apply {
            connectTimeout = 20_000
            readTimeout = 120_000
            requestMethod = "GET"
            setRequestProperty("User-Agent", "ChetMediaShell")
            instanceFollowRedirects = true
        }
        try {
            if (conn.responseCode !in 200..299) {
                throw IllegalStateException("HTTP ${conn.responseCode}")
            }
            conn.inputStream.use { input ->
                FileOutputStream(out).use { output ->
                    input.copyTo(output)
                }
            }
        } finally {
            conn.disconnect()
        }
        if (!out.exists() || out.length() < 1024) {
            throw IllegalStateException("APK too small or missing")
        }
        return out
    }

    internal fun sha256Hex(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { input ->
            val buf = ByteArray(8192)
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                digest.update(buf, 0, n)
            }
        }
        return digest.digest().joinToString("") { b -> "%02x".format(b) }
    }

    private fun installApk(activity: Activity, apk: File) {
        val uri =
            FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.fileprovider",
                apk,
            )
        val intent =
            Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        activity.startActivity(intent)
    }
}
