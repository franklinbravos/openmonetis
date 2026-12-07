package br.com.openmonetis.companion.ui

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.lifecycleScope
import br.com.openmonetis.companion.service.SyncWorker
import br.com.openmonetis.companion.ui.navigation.AppNavigation
import br.com.openmonetis.companion.ui.navigation.Screen
import br.com.openmonetis.companion.ui.theme.OpenMonetisCompanionTheme
import br.com.openmonetis.companion.util.SecureStorage
import br.com.openmonetis.companion.web.NativeGoogleAuth
import br.com.openmonetis.companion.web.TokenProvisioner
import br.com.openmonetis.companion.web.WebAppController
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch
import java.io.File
import javax.inject.Inject

/**
 * App único do OpenMonetis: a tela principal é a interface web completa (WebView)
 * e as telas nativas cuidam da captura de notificações dos apps de banco.
 */
@AndroidEntryPoint
class MainActivity : ComponentActivity(), WebAppController.Host {

    @Inject
    lateinit var secureStorage: SecureStorage

    @Inject
    lateinit var tokenProvisioner: TokenProvisioner

    lateinit var webController: WebAppController
        private set

    private val offline = mutableStateOf(false)
    private val showCapturePrompt = mutableStateOf(false)

    /** Pedidos de navegação vindos de deep link/ponte JS (guardados até a UI consumir). */
    private val navigationRequests = Channel<String>(Channel.BUFFERED)

    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private var cameraOutputUri: Uri? = null

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val callback = fileChooserCallback ?: return@registerForActivityResult
            fileChooserCallback = null
            callback.onReceiveValue(parseFileChooserResult(result.resultCode, result.data))
            cameraOutputUri = null
        }

    private val notificationPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        webController = WebAppController(
            context = this,
            serverUrlProvider = { secureStorage.serverUrl },
            host = this
        )

        setContent {
            OpenMonetisCompanionTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    AppNavigation(
                        webController = webController,
                        navigationRequests = navigationRequests.receiveAsFlow(),
                        offline = offline.value,
                        onRetry = ::retryLoad,
                        showCapturePrompt = showCapturePrompt.value,
                        onCapturePromptConfirm = {
                            showCapturePrompt.value = false
                            secureStorage.capturePromptShown = true
                            requestNotificationPermissionIfNeeded()
                            navigationRequests.trySend(Screen.Capture.route)
                        },
                        onCapturePromptDismiss = {
                            showCapturePrompt.value = false
                            secureStorage.capturePromptShown = true
                        },
                        onExit = { finish() },
                        onDisconnected = ::onDisconnected
                    )
                }
            }
        }

        if (savedInstanceState == null) handleIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        webController.webView.onResume()
    }

    override fun onPause() {
        webController.webView.onPause()
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onDestroy() {
        webController.webView.destroy()
        super.onDestroy()
    }

    private fun handleIntent(intent: Intent?) {
        val uri = intent?.data ?: return
        if (uri.scheme == "openmonetis") onDeepLink(uri)
    }

    // region WebAppController.Host

    override fun onDeepLink(uri: Uri) {
        when (uri.host) {
            "auth" -> handleGoogleCallback(uri)
            "capture" -> navigationRequests.trySend(Screen.Capture.route)
        }
    }

    override fun onStartGoogleLogin() {
        NativeGoogleAuth.start(this, secureStorage)
    }

    override fun onOpenCaptureSettings() {
        navigationRequests.trySend(Screen.Capture.route)
    }

    override fun onPageLoaded(url: String) {
        offline.value = false
        if (isAuthPage(url)) return

        lifecycleScope.launch {
            if (tokenProvisioner.provisionIfNeeded()) {
                SyncWorker.enqueue(applicationContext)
            }
            maybeShowCapturePrompt()
        }
    }

    override fun onMainFrameError() {
        offline.value = true
    }

    override fun onShowFileChooser(
        callback: ValueCallback<Array<Uri>>,
        params: WebChromeClient.FileChooserParams
    ): Boolean {
        fileChooserCallback?.onReceiveValue(null)
        fileChooserCallback = callback

        val contentIntent = params.createIntent().apply {
            if (params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            }
        }
        val accepts = params.acceptTypes.filter { it.isNotBlank() }
        val wantsImages = accepts.isEmpty() || accepts.any { it.startsWith("image") || it == "*/*" }

        val extraIntents = mutableListOf<Intent>()
        if (wantsImages) cameraIntent()?.let { extraIntents += it }

        val chooser = Intent.createChooser(contentIntent, params.title ?: "Escolher arquivo").apply {
            if (extraIntents.isNotEmpty()) {
                putExtra(Intent.EXTRA_INITIAL_INTENTS, extraIntents.toTypedArray())
            }
        }

        return try {
            fileChooserLauncher.launch(chooser)
            true
        } catch (e: Exception) {
            fileChooserCallback = null
            false
        }
    }

    // endregion

    private fun handleGoogleCallback(uri: Uri) {
        navigationRequests.trySend(Screen.Web.route)
        when (val result = NativeGoogleAuth.handleCallback(uri, secureStorage)) {
            is NativeGoogleAuth.Result.Exchange ->
                webController.post(result.url, result.postBody)
            is NativeGoogleAuth.Result.Failure ->
                webController.load(result.url)
            NativeGoogleAuth.Result.Ignored -> Unit
        }
    }

    private fun cameraIntent(): Intent? {
        val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
        if (intent.resolveActivity(packageManager) == null) return null
        return try {
            val dir = File(cacheDir, "camera").apply { mkdirs() }
            val file = File.createTempFile("foto-", ".jpg", dir)
            val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
            cameraOutputUri = uri
            intent.putExtra(MediaStore.EXTRA_OUTPUT, uri)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (e: Exception) {
            null
        }
    }

    private fun parseFileChooserResult(resultCode: Int, data: Intent?): Array<Uri>? {
        if (resultCode != RESULT_OK) return null

        val clip = data?.clipData
        if (clip != null && clip.itemCount > 0) {
            return Array(clip.itemCount) { clip.getItemAt(it).uri }
        }
        data?.data?.let { return arrayOf(it) }

        // Sem dados no retorno: foi a câmera, que gravou no EXTRA_OUTPUT
        val camera = cameraOutputUri ?: return null
        val size = contentResolver.openFileDescriptor(camera, "r")?.use { it.statSize } ?: 0L
        return if (size > 0) arrayOf(camera) else null
    }

    private fun isAuthPage(url: String): Boolean {
        val path = Uri.parse(url).path ?: "/"
        return path == "/" || path.startsWith("/login") || path.startsWith("/signup") ||
            path.startsWith("/auth") || path.startsWith("/invite") ||
            path.startsWith("/change-password-required")
    }

    private fun maybeShowCapturePrompt() {
        if (secureStorage.capturePromptShown) return
        if (secureStorage.accessToken.isNullOrBlank()) return
        val enabled = NotificationManagerCompat.getEnabledListenerPackages(this)
            .contains(packageName)
        if (enabled) {
            secureStorage.capturePromptShown = true
            return
        }
        showCapturePrompt.value = true
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        val granted = ContextCompat.checkSelfPermission(
            this, Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
        if (!granted) notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    private fun retryLoad() {
        offline.value = false
        val current = webController.webView.url
        if (current != null && webController.isServerUrl(current)) {
            webController.webView.reload()
        } else {
            webController.loadServer()
        }
    }

    /** "Desconectar" nas configurações: limpa sessão web e volta ao setup. */
    private fun onDisconnected() {
        CookieManager.getInstance().removeAllCookies(null)
        CookieManager.getInstance().flush()
        webController.webView.loadUrl("about:blank")
        webController.webView.clearHistory()
        webController.needsInitialLoad = true
    }
}
