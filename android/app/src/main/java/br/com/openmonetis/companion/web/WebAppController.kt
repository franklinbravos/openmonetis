package br.com.openmonetis.companion.web

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Base64
import android.util.Log
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import br.com.openmonetis.companion.BuildConfig
import br.com.openmonetis.companion.R

/**
 * WebView único da interface do OpenMonetis. Vive na Activity (sobrevive à navegação
 * entre a tela web e as telas nativas de captura).
 */
class WebAppController(
    private val context: Context,
    private val serverUrlProvider: () -> String?,
    private val host: Host
) {
    interface Host {
        fun onShowFileChooser(
            callback: ValueCallback<Array<Uri>>,
            params: WebChromeClient.FileChooserParams
        ): Boolean
        fun onStartGoogleLogin()
        fun onOpenCaptureSettings()
        fun onPageLoaded(url: String)
        fun onMainFrameError()
        fun onDeepLink(uri: Uri)
    }

    private val mainHandler = Handler(Looper.getMainLooper())

    @SuppressLint("SetJavaScriptEnabled")
    val webView: WebView = WebView(context).apply {
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.mediaPlaybackRequiresUserGesture = true
        settings.allowFileAccess = false
        settings.allowContentAccess = true
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.setSupportMultipleWindows(false)
        settings.userAgentString = "${settings.userAgentString} OpenMonetisAndroid/${BuildConfig.VERSION_NAME}"
        setBackgroundColor(android.graphics.Color.TRANSPARENT)

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)

        addJavascriptInterface(Bridge(), BRIDGE_NAME)
        webViewClient = Client()
        webChromeClient = ChromeClient()
        setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            handleDownload(url, userAgent, contentDisposition, mimeType)
        }
    }

    private var installedScriptOrigin: String? = null

    /** true até a primeira carga do servidor (ou depois de "Desconectar"). */
    var needsInitialLoad = true

    fun loadServer(path: String = "/") {
        val base = serverUrlProvider()?.trimEnd('/') ?: return
        load("$base$path")
    }

    fun load(url: String) {
        needsInitialLoad = false
        serverUrlProvider()?.let { installDocumentStartScript(it.trimEnd('/')) }
        webView.loadUrl(url)
    }

    fun post(url: String, body: ByteArray) {
        needsInitialLoad = false
        serverUrlProvider()?.let { installDocumentStartScript(it.trimEnd('/')) }
        webView.postUrl(url, body)
    }

    /** Script injetado antes da página: downloads de blob/data viram arquivos no aparelho. */
    private fun installDocumentStartScript(base: String) {
        val origin = originOf(base) ?: return
        if (installedScriptOrigin == origin) return
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return
        WebViewCompat.addDocumentStartJavaScript(webView, DOCUMENT_START_SCRIPT, setOf(origin))
        installedScriptOrigin = origin
    }

    fun isServerUrl(url: String?): Boolean {
        val target = originOf(url) ?: return false
        return target == originOf(serverUrlProvider())
    }

    // region WebViewClient

    private inner class Client : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val uri = request.url
            return when {
                uri.scheme == "openmonetis" -> {
                    host.onDeepLink(uri)
                    true
                }
                isServerUrl(uri.toString()) -> false
                // Fluxos de login/consentimento do Google exibidos em iframe/popup ficam no WebView
                uri.host == "accounts.google.com" && !request.isForMainFrame -> false
                else -> {
                    openExternally(uri)
                    true
                }
            }
        }

        override fun onPageFinished(view: WebView, url: String) {
            super.onPageFinished(view, url)
            CookieManager.getInstance().flush()
            if (isServerUrl(url)) host.onPageLoaded(url)
        }

        override fun onReceivedError(
            view: WebView,
            request: WebResourceRequest,
            error: WebResourceError
        ) {
            if (request.isForMainFrame) host.onMainFrameError()
        }
    }

    private inner class ChromeClient : WebChromeClient() {
        override fun onShowFileChooser(
            webView: WebView,
            filePathCallback: ValueCallback<Array<Uri>>,
            fileChooserParams: FileChooserParams
        ): Boolean = host.onShowFileChooser(filePathCallback, fileChooserParams)
    }

    // endregion

    // region Ponte JS (window.OpenMonetisAndroid)

    private inner class Bridge {
        @JavascriptInterface
        fun startGoogleLogin() = onMainIfTrusted { host.onStartGoogleLogin() }

        @JavascriptInterface
        fun openCaptureSettings() = onMainIfTrusted { host.onOpenCaptureSettings() }

        @JavascriptInterface
        fun getAppVersion(): String = BuildConfig.VERSION_NAME

        @JavascriptInterface
        fun saveBase64File(base64: String, fileName: String?, mimeType: String?) =
            onMainIfTrusted { saveBase64(base64, fileName, mimeType) }
    }

    /** A ponte só age se a página principal for o servidor configurado. */
    private fun onMainIfTrusted(block: () -> Unit) {
        mainHandler.post {
            if (isServerUrl(webView.url)) block()
        }
    }

    // endregion

    // region Downloads

    private fun handleDownload(
        url: String,
        userAgent: String?,
        contentDisposition: String?,
        mimeType: String?
    ) {
        if (url.startsWith("blob:") || url.startsWith("data:")) {
            // Normalmente interceptado pelo script de documento; fallback aqui.
            val name = URLUtil.guessFileName(url, contentDisposition, mimeType)
            webView.evaluateJavascript(
                "window.__omSaveBlob && window.__omSaveBlob(${jsString(url)}, ${jsString(name)});",
                null
            )
            return
        }

        try {
            val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType)
            val request = DownloadManager.Request(Uri.parse(url)).apply {
                setMimeType(mimeType)
                CookieManager.getInstance().getCookie(url)?.let { addRequestHeader("Cookie", it) }
                userAgent?.let { addRequestHeader("User-Agent", it) }
                setTitle(fileName)
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
            }
            context.getSystemService(DownloadManager::class.java).enqueue(request)
            toast(R.string.download_started)
        } catch (e: Exception) {
            Log.e(TAG, "Download failed", e)
            toast(R.string.download_failed)
        }
    }

    private fun saveBase64(base64: String, fileName: String?, mimeType: String?) {
        try {
            val bytes = Base64.decode(base64, Base64.DEFAULT)
            val name = fileName?.takeIf { it.isNotBlank() } ?: "openmonetis-${System.currentTimeMillis()}"
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, name)
                put(MediaStore.Downloads.MIME_TYPE, mimeType ?: "application/octet-stream")
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("MediaStore insert failed")
            resolver.openOutputStream(uri)?.use { it.write(bytes) }
            values.clear()
            values.put(MediaStore.Downloads.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            toast(R.string.download_saved)
        } catch (e: Exception) {
            Log.e(TAG, "Saving file failed", e)
            toast(R.string.download_failed)
        }
    }

    // endregion

    private fun openExternally(uri: Uri) {
        try {
            context.startActivity(
                Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        } catch (_: ActivityNotFoundException) {
            Log.w(TAG, "No app to open $uri")
        }
    }

    private fun toast(resId: Int) =
        Toast.makeText(context, resId, Toast.LENGTH_SHORT).show()

    companion object {
        private const val TAG = "WebAppController"
        const val BRIDGE_NAME = "OpenMonetisAndroid"

        fun originOf(url: String?): String? {
            val uri = url?.let { Uri.parse(it) } ?: return null
            val scheme = uri.scheme ?: return null
            val host = uri.host ?: return null
            val port = if (uri.port == -1) "" else ":${uri.port}"
            return "$scheme://$host$port"
        }

        private fun jsString(value: String): String =
            "'" + value.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "") + "'"

        /**
         * - adia `URL.revokeObjectURL` (a página costuma revogar logo após o clique);
         * - intercepta `<a download href="blob:|data:">` (clique e `.click()` programático)
         *   e entrega o conteúdo em base64 para a ponte salvar em Downloads.
         */
        private val DOCUMENT_START_SCRIPT = """
            (function () {
              if (window.__omAndroidInstalled) return;
              window.__omAndroidInstalled = true;
              var bridge = window.$BRIDGE_NAME;
              if (!bridge) return;
              var revoke = URL.revokeObjectURL.bind(URL);
              URL.revokeObjectURL = function (u) { setTimeout(function () { revoke(u); }, 60000); };
              function isLocal(h) { return h && (h.indexOf('blob:') === 0 || h.indexOf('data:') === 0); }
              window.__omSaveBlob = function (href, name) {
                fetch(href).then(function (r) { return r.blob(); }).then(function (b) {
                  var fr = new FileReader();
                  fr.onloadend = function () {
                    var s = String(fr.result);
                    bridge.saveBase64File(s.substring(s.indexOf(',') + 1), name || 'arquivo', b.type || 'application/octet-stream');
                  };
                  fr.readAsDataURL(b);
                });
              };
              document.addEventListener('click', function (e) {
                var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
                if (!a || !isLocal(a.href)) return;
                e.preventDefault();
                e.stopPropagation();
                window.__omSaveBlob(a.href, a.getAttribute('download'));
              }, true);
              var originalClick = HTMLAnchorElement.prototype.click;
              HTMLAnchorElement.prototype.click = function () {
                if (isLocal(this.href)) { window.__omSaveBlob(this.href, this.getAttribute('download')); return; }
                return originalClick.call(this);
              };
            })();
        """.trimIndent()
    }
}
