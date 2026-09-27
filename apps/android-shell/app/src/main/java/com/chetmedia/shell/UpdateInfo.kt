package com.chetmedia.shell

/**
 * Remote update metadata from public GitHub Releases
 * ([Nanda070/chetmedia.com](https://github.com/Nanda070/chetmedia.com/releases)).
 */
data class UpdateInfo(
    val versionName: String,
    val versionCode: Int?,
    val apkUrl: String,
    val releaseNotes: String?,
    val tag: String,
)
