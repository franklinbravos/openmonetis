package br.com.openmonetis.companion.web

import android.os.Build
import android.util.Log
import android.webkit.CookieManager
import br.com.openmonetis.companion.data.remote.OpenMonetisApi
import br.com.openmonetis.companion.data.remote.dto.ProvisionDeviceRequest
import br.com.openmonetis.companion.util.SecureStorage
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Login único: quando o usuário está logado no WebView, usa os cookies da sessão
 * para pedir ao servidor o token da inbox (`opm_…`). O usuário nunca cola token.
 */
@Singleton
class TokenProvisioner @Inject constructor(
    private val api: OpenMonetisApi,
    private val secureStorage: SecureStorage
) {
    private val mutex = Mutex()

    /** @return true quando um token novo foi gravado. */
    suspend fun provisionIfNeeded(): Boolean = mutex.withLock {
        if (!secureStorage.accessToken.isNullOrBlank()) return false
        val serverUrl = secureStorage.serverUrl ?: return false
        val cookie = CookieManager.getInstance().getCookie(serverUrl)
        if (cookie.isNullOrBlank()) return false

        return try {
            val response = api.provisionDevice(
                cookie = cookie,
                app = "android",
                request = ProvisionDeviceRequest(
                    deviceId = secureStorage.getOrCreateDeviceId(),
                    deviceName = deviceName()
                )
            )
            val body = response.body()
            if (response.isSuccessful && !body?.token.isNullOrBlank()) {
                secureStorage.saveCredentials(
                    serverUrl = serverUrl,
                    accessToken = body!!.token!!,
                    refreshToken = null,
                    tokenId = body.tokenId,
                    tokenName = body.tokenName
                )
                true
            } else {
                Log.w(TAG, "Provisioning refused: HTTP ${response.code()}")
                false
            }
        } catch (e: Exception) {
            Log.w(TAG, "Provisioning failed", e)
            false
        }
    }

    private fun deviceName(): String {
        val manufacturer = Build.MANUFACTURER.replaceFirstChar { it.uppercase() }
        val model = Build.MODEL
        val name = if (model.startsWith(manufacturer, ignoreCase = true)) model else "$manufacturer $model"
        return name.take(60)
    }

    companion object {
        private const val TAG = "TokenProvisioner"
    }
}
