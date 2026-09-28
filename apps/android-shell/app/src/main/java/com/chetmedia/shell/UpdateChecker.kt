package com.chetmedia.shell

import android.util.Log
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Checks public GitHub Releases for a newer shell APK (no auth token).
 * Primary source: [BuildConfig.UPDATE_RELEASES_API].
 */
object UpdateChecker {
    private const val TAG = "ChetMediaUpdate"
    private val io = Executors.newSingleThreadExecutor()

    fun checkAsync(
        localVersionCode: Int,
        localVersionName: String,
        onResult: (UpdateInfo?) -> Unit,
    ) {
        io.execute {
            val info =
                try {
                    fetchLatest(localVersionCode, localVersionName)
                } catch (e: Exception) {
                    Log.w(TAG, "Update check failed: ${e.message}")
                    null
                }
            onResult(info)
        }
    }

    private fun fetchLatest(localCode: Int, localName: String): UpdateInfo? {
        val api = BuildConfig.UPDATE_RELEASES_API
        if (api.isBlank()) return null

        val conn = (URL(api).openConnection() as HttpURLConnection).apply {
            connectTimeout = 12_000
            readTimeout = 12_000
            requestMethod = "GET"
            setRequestProperty("Accept", "application/vnd.github+json")
            setRequestProperty("User-Agent", "ChetMediaShell/$localCode")
            instanceFollowRedirects = true
        }
        try {
            val code = conn.responseCode
            if (code != 200) {
                Log.w(TAG, "Releases API HTTP $code")
                return null
            }
            val body =
                BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use {
                    it.readText()
                }
            return parseRelease(body, localCode, localName)
        } finally {
            conn.disconnect()
        }
    }

    internal fun parseRelease(json: String, localCode: Int, localName: String): UpdateInfo? {
        val root = JSONObject(json)
        val tag = root.optString("tag_name", "").trim()
        if (tag.isEmpty()) return null

        val versionName = tag.removePrefix("shell-").removePrefix("v").trim()
        if (versionName.isEmpty()) return null

        val body = root.optString("body", "")
        val remoteCode = parseVersionCodeFromBody(body)
        val bodySha = parseSha256FromBody(body)

        val assets = root.optJSONArray("assets") ?: return null
        var apkUrl: String? = null
        var assetSha: String? = null
        for (i in 0 until assets.length()) {
            val a = assets.getJSONObject(i)
            val name = a.optString("name", "")
            val url = a.optString("browser_download_url", "")
            if (name.endsWith(".apk", ignoreCase = true) && url.isNotBlank()) {
                apkUrl = url
                assetSha = normalizeSha256(a.optString("digest", ""))
                break
            }
        }
        if (apkUrl.isNullOrBlank()) return null

        val newer =
            when {
                remoteCode != null -> remoteCode > localCode
                else -> isNewerSemver(versionName, localName)
            }
        if (!newer) return null

        return UpdateInfo(
            versionName = versionName,
            versionCode = remoteCode,
            apkUrl = apkUrl,
            releaseNotes = body.take(800).ifBlank { null },
            tag = tag,
            sha256 = assetSha ?: bodySha,
        )
    }

    /** Optional machine line in release notes: `versionCode: 3` */
    private fun parseVersionCodeFromBody(body: String): Int? {
        val re = Regex("""(?im)^\s*versionCode\s*[:=]\s*(\d+)\s*$""")
        return re.find(body)?.groupValues?.getOrNull(1)?.toIntOrNull()
    }

    /**
     * Optional integrity line in release notes:
     * `sha256: <64 hex>` or `sha256=<64 hex>` (case-insensitive).
     */
    internal fun parseSha256FromBody(body: String): String? {
        val re = Regex("""(?im)^\s*sha256\s*[:=]\s*([a-f0-9]{64})\s*$""")
        return re.find(body)?.groupValues?.getOrNull(1)?.lowercase()
    }

    /**
     * Normalize GitHub asset digest (`sha256:hex`) or bare hex to lowercase hex,
     * or null if missing / not sha256.
     */
    internal fun normalizeSha256(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return null
        val hex =
            when {
                trimmed.startsWith("sha256:", ignoreCase = true) ->
                    trimmed.substringAfter(':').trim()
                trimmed.startsWith("sha-256:", ignoreCase = true) ->
                    trimmed.substringAfter(':').trim()
                else -> trimmed
            }
        if (!hex.matches(Regex("^[a-fA-F0-9]{64}$"))) return null
        return hex.lowercase()
    }

    /** Loose semver compare: major.minor.patch (non-numeric suffix ignored). */
    internal fun isNewerSemver(remote: String, local: String): Boolean {
        val r = parseSemver(remote) ?: return false
        val l = parseSemver(local) ?: return remote != local
        for (i in 0 until 3) {
            if (r[i] != l[i]) return r[i] > l[i]
        }
        return false
    }

    private fun parseSemver(raw: String): IntArray? {
        val core = raw.trim().removePrefix("v").substringBefore('-').substringBefore('+')
        val parts = core.split('.')
        if (parts.isEmpty()) return null
        val out = IntArray(3)
        for (i in 0 until minOf(3, parts.size)) {
            out[i] = parts[i].filter { it.isDigit() }.toIntOrNull() ?: 0
        }
        return out
    }
}
