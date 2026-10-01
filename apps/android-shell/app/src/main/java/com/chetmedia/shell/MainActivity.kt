package com.chetmedia.shell

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.app.UiModeManager
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.view.KeyEvent
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat

/**
 * Thin shell: loads the live site in a system WebView.
 * On TV (leanback / UI_MODE_TYPE_TELEVISION) uses [BuildConfig.TV_START_URL]
 * and a TV UA suffix; otherwise [BuildConfig.START_URL].
 * Back walks WebView history before finishing the activity.
 * Media remote keys are forwarded to the WebView (not swallowed by the Activity).
 * Sideload builds optionally check public Releases for updates (Phase 5).
 */
class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private var audioFocusRequest: AudioFocusRequest? = null
    private var isTvDevice: Boolean = false
    private var updatePromptShown: Boolean = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, true)
        isTvDevice = detectTelevision()

        if (isTvDevice) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }

        val uaSuffix =
            if (isTvDevice) BuildConfig.UA_SUFFIX_TV else BuildConfig.UA_SUFFIX
        val startUrl =
            if (isTvDevice) BuildConfig.TV_START_URL else BuildConfig.START_URL

        webView = WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            isFocusable = true
            isFocusableInTouchMode = true
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            // Landscape TV: without these, System WebView paints phone-width on the left half.
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            settings.setSupportZoom(false)
            settings.builtInZoomControls = false
            settings.displayZoomControls = false
            settings.textZoom = 100
            if (isTvDevice) {
                // 100% of reported CSS width — avoids density quirks shrinking the layout.
                setInitialScale(100)
            }
            settings.userAgentString =
                settings.userAgentString + " " + uaSuffix
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            // Iframe players often need third-party cookies; gated by BuildConfig.
            val cookies = CookieManager.getInstance()
            cookies.setAcceptCookie(true)
            if (BuildConfig.ACCEPT_THIRD_PARTY_COOKIES) {
                cookies.setAcceptThirdPartyCookies(this, true)
            }
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest,
                ): Boolean {
                    val uri = request.url
                    val host = uri.host ?: return false
                    // Stay in-app for chetmedia hosts; allow same-webview nav.
                    if (host == "chetmedia.com" || host.endsWith(".chetmedia.com")) {
                        if (isTvDevice) {
                            val rewritten = rewriteToTvUrl(uri.toString())
                            if (rewritten != null) {
                                view.loadUrl(rewritten)
                                return true
                            }
                        }
                        return false
                    }
                    return false
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    if (!isTvDevice || view == null) return
                    // Reinforce full-bleed viewport on leanback WebViews that ignore meta initially.
                    view.evaluateJavascript(
                        """
                        (function(){
                          var w = Math.max(
                            window.screen && screen.width || 0,
                            window.innerWidth || 0,
                            document.documentElement && document.documentElement.clientWidth || 0
                          );
                          if (!w || w < 800) w = 1920;
                          var meta = document.querySelector('meta[name="viewport"]');
                          if (!meta) {
                            meta = document.createElement('meta');
                            meta.setAttribute('name','viewport');
                            document.head.appendChild(meta);
                          }
                          meta.setAttribute(
                            'content',
                            'width=' + w + ', initial-scale=1, maximum-scale=1, viewport-fit=cover'
                          );
                          document.documentElement.style.zoom = '1';
                          document.documentElement.style.width = '100%';
                          document.body && (document.body.style.width = '100%');
                        })();
                        """.trimIndent(),
                        null,
                    )
                }
            }
        }
        setContentView(webView)
        webView.requestFocus()

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            },
        )

        requestPlaybackAudioFocus()

        val restore = savedInstanceState?.getBundle(STATE_WEB)
        if (restore != null) {
            webView.restoreState(restore)
        } else {
            webView.loadUrl(startUrl)
        }

        maybeCheckForUpdates()
    }

    private fun maybeCheckForUpdates() {
        if (!BuildConfig.ENABLE_SIDELOAD_UPDATER) return
        if (updatePromptShown) return
        val localCode = BuildConfig.VERSION_CODE
        val localName = BuildConfig.VERSION_NAME
        UpdateChecker.checkAsync(localCode, localName) { info ->
            if (info == null) return@checkAsync
            runOnUiThread {
                if (isFinishing || updatePromptShown) return@runOnUiThread
                updatePromptShown = true
                showUpdateDialog(info, localName)
            }
        }
    }

    private fun showUpdateDialog(info: UpdateInfo, localName: String) {
        val message =
            getString(R.string.update_available_message, localName, info.versionName)
        AlertDialog.Builder(this)
            .setTitle(R.string.update_available_title)
            .setMessage(message)
            .setNegativeButton(R.string.update_later, null)
            .setPositiveButton(R.string.update_now) { _, _ ->
                ApkInstaller.downloadAndInstall(this, info) { err ->
                    Toast.makeText(this, err, Toast.LENGTH_LONG).show()
                    // Allow retry after enabling unknown sources
                    updatePromptShown = false
                }
            }
            .show()
    }

    /**
     * Forward media / transport keys into the WebView so the remote play/pause
     * is not eaten by the Activity (and so page JS can react when supported).
     * D-pad / Enter fall through to the focused WebView via the normal path.
     */
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        when (event.keyCode) {
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE,
            KeyEvent.KEYCODE_MEDIA_PLAY,
            KeyEvent.KEYCODE_MEDIA_PAUSE,
            KeyEvent.KEYCODE_MEDIA_FAST_FORWARD,
            KeyEvent.KEYCODE_MEDIA_REWIND,
            KeyEvent.KEYCODE_MEDIA_NEXT,
            KeyEvent.KEYCODE_MEDIA_PREVIOUS,
            KeyEvent.KEYCODE_MEDIA_STOP,
            -> {
                if (webView.dispatchKeyEvent(event)) {
                    return true
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        val webState = Bundle()
        webView.saveState(webState)
        outState.putBundle(STATE_WEB, webState)
    }

    override fun onDestroy() {
        abandonPlaybackAudioFocus()
        (webView.parent as? ViewGroup)?.removeView(webView)
        webView.destroy()
        super.onDestroy()
    }

    private fun detectTelevision(): Boolean {
        val uiMode = getSystemService(UiModeManager::class.java)
        if (uiMode?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION) {
            return true
        }
        return packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK)
    }

    /**
     * Keep the leanback shell on /tv routes when a full navigation would land on the
     * phone/desktop site (empty home rails, mobile chrome on a 10-foot UI).
     * Returns null when the URL is already TV-safe or should load as-is.
     */
    private fun rewriteToTvUrl(raw: String): String? {
        val uri = android.net.Uri.parse(raw)
        val path = uri.path?.trimEnd('/')?.ifEmpty { "/" } ?: "/"
        if (path == "/tv" || path.startsWith("/tv/")) return null
        if (path.startsWith("/api/") || path.startsWith("/_next/") ||
            path.startsWith("/icons/") || path.startsWith("/favicon")
        ) {
            return null
        }

        val mapped: String = when {
            path == "/" || path == "/catalog" || path == "/top" -> "/tv"
            path == "/search" -> "/tv/search"
            path == "/login" -> "/tv/login"
            path.matches(Regex("^/anime/[^/]+$")) ->
                "/tv/" + path.removePrefix("/anime/")
            path.matches(Regex("^/watch/[^/]+/\\d+$")) -> {
                val parts = path.removePrefix("/watch/").split("/")
                "/tv/${parts[0]}/${parts[1]}"
            }
            else -> "/tv"
        }

        val builder = uri.buildUpon().path(mapped).clearQuery()
        // Preserve search query for /search → /tv/search
        if (path == "/search") {
            uri.getQueryParameter("q")?.let { builder.appendQueryParameter("q", it) }
        }
        if (path == "/login") {
            uri.getQueryParameter("next")?.let { builder.appendQueryParameter("next", it) }
        }
        val out = builder.build().toString()
        return if (out == raw) null else out
    }

    private fun requestPlaybackAudioFocus() {
        val am = getSystemService(AudioManager::class.java) ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val attrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE)
                .build()
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(attrs)
                .setOnAudioFocusChangeListener { /* WebView owns playback; no ducking logic yet */ }
                .build()
            audioFocusRequest = req
            am.requestAudioFocus(req)
        } else {
            @Suppress("DEPRECATION")
            am.requestAudioFocus(
                null,
                AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN,
            )
        }
    }

    private fun abandonPlaybackAudioFocus() {
        val am = getSystemService(AudioManager::class.java) ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            audioFocusRequest?.let { am.abandonAudioFocusRequest(it) }
            audioFocusRequest = null
        } else {
            @Suppress("DEPRECATION")
            am.abandonAudioFocus(null)
        }
    }

    companion object {
        private const val STATE_WEB = "web_state"
    }
}
