package br.com.openmonetis.companion.ui.screens.setup

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import br.com.openmonetis.companion.BuildConfig
import br.com.openmonetis.companion.data.remote.OpenMonetisApi
import br.com.openmonetis.companion.util.SecureStorage
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import javax.inject.Inject

data class SetupUiState(
    val step: SetupStep = SetupStep.SERVER_URL,
    /** Só o endereço (domínio/porta/caminho); o protocolo fica em [scheme]. */
    val serverUrl: String = "",
    val scheme: String = SCHEME_HTTPS,
    val token: String = "",
    val isLoading: Boolean = false,
    val error: String? = null,
    val serverName: String? = null,
    val serverVersion: String? = null
)

const val SCHEME_HTTPS = "https://"
const val SCHEME_HTTP = "http://"

/** Separa "https://dominio" em protocolo + endereço; sem protocolo, assume https. */
internal fun splitServerUrl(raw: String): Pair<String, String> {
    val trimmed = raw.trim()
    return when {
        trimmed.startsWith(SCHEME_HTTPS, ignoreCase = true) -> SCHEME_HTTPS to trimmed.drop(SCHEME_HTTPS.length)
        trimmed.startsWith(SCHEME_HTTP, ignoreCase = true) -> SCHEME_HTTP to trimmed.drop(SCHEME_HTTP.length)
        else -> SCHEME_HTTPS to trimmed
    }
}

enum class SetupStep {
    SERVER_URL,
    TOKEN
}

@HiltViewModel
class SetupViewModel @Inject constructor(
    private val secureStorage: SecureStorage,
    private val api: OpenMonetisApi
) : ViewModel() {

    private val _uiState = MutableStateFlow(
        splitServerUrl(BuildConfig.DEFAULT_SERVER_URL).let { (scheme, address) ->
            SetupUiState(serverUrl = address, scheme = scheme)
        }
    )
    val uiState: StateFlow<SetupUiState> = _uiState.asStateFlow()

    // App único: basta o servidor. O login acontece na própria interface web e o
    // token da inbox é provisionado automaticamente depois dele.
    private val _isConfigured = MutableStateFlow(secureStorage.hasServerUrl())
    val isConfigured: StateFlow<Boolean> = _isConfigured.asStateFlow()

    fun updateServerUrl(url: String) {
        // Se colarem a URL completa, o protocolo vai para o seletor
        val hasScheme = url.trim().startsWith(SCHEME_HTTP, ignoreCase = true) ||
            url.trim().startsWith(SCHEME_HTTPS, ignoreCase = true)
        _uiState.value = if (hasScheme) {
            val (scheme, address) = splitServerUrl(url)
            _uiState.value.copy(serverUrl = address, scheme = scheme, error = null)
        } else {
            _uiState.value.copy(serverUrl = url.trim(), error = null)
        }
    }

    fun updateScheme(scheme: String) {
        _uiState.value = _uiState.value.copy(scheme = scheme, error = null)
    }

    fun updateToken(token: String) {
        _uiState.value = _uiState.value.copy(token = token, error = null)
    }

    fun verifyServerConnection() {
        val url = _uiState.value.scheme + _uiState.value.serverUrl.trim().trimEnd('/')

        // Validate URL format
        val httpUrl = url.toHttpUrlOrNull()
        if (httpUrl == null) {
            _uiState.value = _uiState.value.copy(error = "URL inválida")
            return
        }

        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)

            try {
                // Temporarily set the server URL for the API call
                secureStorage.serverUrl = url

                val response = api.healthCheck()

                if (response.isSuccessful && response.body()?.status == "ok") {
                    val body = response.body()
                    secureStorage.serverUrl = url.trimEnd('/')
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        serverName = body?.name,
                        serverVersion = body?.version
                    )
                    _isConfigured.value = true
                } else {
                    secureStorage.serverUrl = null
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = response.body()?.message ?: "Servidor não disponível"
                    )
                }
            } catch (e: Exception) {
                secureStorage.serverUrl = null
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    error = "Não foi possível conectar: ${e.message}"
                )
            }
        }
    }

    fun verifyToken() {
        val token = _uiState.value.token.trim()

        if (token.isBlank()) {
            _uiState.value = _uiState.value.copy(error = "Token não pode estar vazio")
            return
        }

        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(isLoading = true, error = null)

            try {
                // Temporarily set the token for verification
                secureStorage.accessToken = token

                val response = api.verifyToken()

                if (response.isSuccessful && response.body()?.valid == true) {
                    val body = response.body()

                    // Save credentials permanently
                    secureStorage.saveCredentials(
                        serverUrl = _uiState.value.serverUrl,
                        accessToken = token,
                        refreshToken = null, // Will be set if we implement refresh
                        tokenId = body?.tokenId,
                        tokenName = body?.tokenName
                    )

                    _uiState.value = _uiState.value.copy(isLoading = false)
                    _isConfigured.value = true
                } else {
                    secureStorage.accessToken = null
                    _uiState.value = _uiState.value.copy(
                        isLoading = false,
                        error = response.body()?.error ?: "Token inválido"
                    )
                }
            } catch (e: Exception) {
                secureStorage.accessToken = null
                _uiState.value = _uiState.value.copy(
                    isLoading = false,
                    error = "Erro ao validar token: ${e.message}"
                )
            }
        }
    }

    fun goBackToServerStep() {
        secureStorage.serverUrl = null
        _uiState.value = _uiState.value.copy(
            step = SetupStep.SERVER_URL,
            error = null
        )
    }
}
