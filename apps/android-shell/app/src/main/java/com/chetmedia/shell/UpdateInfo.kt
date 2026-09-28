package com.chetmedia.shell

/**
 * Remote update metadata from public GitHub Releases
 * ([Nanda070/chetmedia.com](https://github.com/Nanda070/chetmedia.com/releases)).
 *
 * [sha256] is optional: GitHub asset `digest`, or a `sha256:` / `sha256=` line in
 * release notes. When present, [ApkInstaller] verifies the downloaded APK.
 */
data class UpdateInfo(
    val versionName: String,
    val versionCode: Int?,
    val apkUrl: String,
    val releaseNotes: String?,
    val tag: String,
    val sha256: String? = null,
)
