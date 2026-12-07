package br.com.openmonetis.companion.web

import android.app.Activity
import android.net.Uri
import android.util.Base64
import androidx.browser.customtabs.CustomTabsIntent
import br.com.openmonetis.companion.util.SecureStorage
import java.security.MessageDigest
import java.security.SecureRandom

/**
 * Login com Google fora do WebView (o Google bloqueia OAuth em WebView).
 *
 * 1. Gera state + verifier (PKCE) e abre `/auth/native/google` numa Custom Tab.
 * 2. O servidor devolve `openmonetis://auth/google?state&code` ao app.
 * 3. O WebView faz POST de `code` + `verifier` em `/auth/native/exchange`,
 *    que cria a sessão nos cookies do próprio WebView.
 */
object NativeGoogleAuth {

    private val random = SecureRandom()

    fun start(activity: Activity, secureStorage: SecureStorage) {
        val serverUrl = secureStorage.serverUrl?.trimEnd('/') ?: return
        val state = randomToken(24)
        val verifier = randomToken(32) // 43 caracteres base64url
        secureStorage.pendingGoogleState = state
        secureStorage.pendingGoogleVerifier = verifier

        val url = Uri.parse("$serverUrl/auth/native/google").buildUpon()
            .appendQueryParameter("state", state)
            .appendQueryParameter("challenge", challengeFor(verifier))
            .build()

        CustomTabsIntent.Builder()
            .setShowTitle(true)
            .build()
            .launchUrl(activity, url)
    }

    sealed interface Result {
        /** Corpo do POST para `/auth/native/exchange`. */
        data class Exchange(val url: String, val postBody: ByteArray) : Result
        data class Failure(val url: String) : Result
        data object Ignored : Result
    }

    /** Trata `openmonetis://auth/google?...` e diz o que o WebView deve carregar. */
    fun handleCallback(uri: Uri, secureStorage: SecureStorage): Result {
        val serverUrl = secureStorage.serverUrl?.trimEnd('/') ?: return Result.Ignored
        val expectedState = secureStorage.pendingGoogleState
        val verifier = secureStorage.pendingGoogleVerifier
        val state = uri.getQueryParameter("state")

        if (expectedState == null || verifier == null || state != expectedState) {
            return Result.Ignored
        }
        secureStorage.pendingGoogleState = null
        secureStorage.pendingGoogleVerifier = null

        val error = uri.getQueryParameter("error")
        val code = uri.getQueryParameter("code")
        if (error != null || code.isNullOrBlank()) {
            val reason = Uri.encode(error ?: "oauth_callback_failed")
            return Result.Failure("$serverUrl/?error=$reason")
        }

        val body = "code=${Uri.encode(code)}&verifier=${Uri.encode(verifier)}"
        return Result.Exchange("$serverUrl/auth/native/exchange", body.toByteArray())
    }

    private fun randomToken(bytes: Int): String {
        val buffer = ByteArray(bytes)
        random.nextBytes(buffer)
        return base64Url(buffer)
    }

    private fun challengeFor(verifier: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray())
        return base64Url(digest)
    }

    private fun base64Url(data: ByteArray): String =
        Base64.encodeToString(data, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
}
