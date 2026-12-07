package br.com.openmonetis.companion.ui.screens.setup

import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Cloud
import androidx.compose.material.icons.filled.Key
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import br.com.openmonetis.companion.R

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SetupScreen(
    onSetupComplete: () -> Unit,
    viewModel: SetupViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsState()
    val isConfigured by viewModel.isConfigured.collectAsState()

    LaunchedEffect(isConfigured) {
        if (isConfigured) {
            onSetupComplete()
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        when (uiState.step) {
                            SetupStep.SERVER_URL -> stringResource(R.string.setup_server_title)
                            SetupStep.TOKEN -> stringResource(R.string.setup_token_title)
                        }
                    )
                },
                navigationIcon = {
                    if (uiState.step == SetupStep.TOKEN) {
                        IconButton(onClick = { viewModel.goBackToServerStep() }) {
                            Icon(
                                Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = "Voltar"
                            )
                        }
                    }
                }
            )
        }
    ) { paddingValues ->
        AnimatedContent(
            targetState = uiState.step,
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues),
            label = "setup_step"
        ) { step ->
            when (step) {
                SetupStep.SERVER_URL -> ServerUrlStep(
                    serverUrl = uiState.serverUrl,
                    scheme = uiState.scheme,
                    onSchemeChange = viewModel::updateScheme,
                    isLoading = uiState.isLoading,
                    error = uiState.error,
                    onServerUrlChange = viewModel::updateServerUrl,
                    onVerifyConnection = viewModel::verifyServerConnection
                )
                SetupStep.TOKEN -> TokenStep(
                    token = uiState.token,
                    isLoading = uiState.isLoading,
                    error = uiState.error,
                    serverName = uiState.serverName,
                    onTokenChange = viewModel::updateToken,
                    onVerifyToken = viewModel::verifyToken
                )
            }
        }
    }
}

@Composable
@OptIn(ExperimentalMaterial3Api::class)
private fun ServerUrlStep(
    serverUrl: String,
    scheme: String,
    onSchemeChange: (String) -> Unit,
    isLoading: Boolean,
    error: String?,
    onServerUrlChange: (String) -> Unit,
    onVerifyConnection: () -> Unit
) {
    // Rola e sobe junto com o teclado, para o campo e o botão ficarem visíveis
    Column(
        modifier = Modifier
            .fillMaxSize()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(0.dp, Alignment.CenterVertically)
    ) {
        Icon(
            imageVector = Icons.Default.Cloud,
            contentDescription = null,
            modifier = Modifier.size(64.dp),
            tint = MaterialTheme.colorScheme.primary
        )

        Spacer(modifier = Modifier.height(24.dp))

        Text(
            text = stringResource(R.string.setup_server_description),
            style = MaterialTheme.typography.bodyLarge,
            textAlign = TextAlign.Center,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        Spacer(modifier = Modifier.height(32.dp))

        val schemes = listOf(SCHEME_HTTPS, SCHEME_HTTP)
        SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
            schemes.forEachIndexed { index, option ->
                SegmentedButton(
                    selected = scheme == option,
                    onClick = { onSchemeChange(option) },
                    shape = SegmentedButtonDefaults.itemShape(index = index, count = schemes.size)
                ) {
                    Text(option.removeSuffix("://"))
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        OutlinedTextField(
            value = serverUrl,
            onValueChange = onServerUrlChange,
            label = { Text(stringResource(R.string.setup_server_url_label)) },
            placeholder = { Text(stringResource(R.string.setup_server_url_placeholder)) },
            prefix = { Text(scheme) },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.Uri,
                imeAction = ImeAction.Go,
                autoCorrectEnabled = false
            ),
            keyboardActions = KeyboardActions(
                onGo = { if (serverUrl.isNotBlank() && !isLoading) onVerifyConnection() }
            ),
            isError = error != null,
            supportingText = when {
                error != null -> { { Text(error, color = MaterialTheme.colorScheme.error) } }
                scheme == SCHEME_HTTP -> { { Text(stringResource(R.string.setup_http_warning)) } }
                else -> null
            }
        )

        Spacer(modifier = Modifier.height(24.dp))

        Button(
            onClick = onVerifyConnection,
            modifier = Modifier.fillMaxWidth(),
            enabled = serverUrl.isNotBlank() && !isLoading
        ) {
            if (isLoading) {
                CircularProgressIndicator(
                    modifier = Modifier.size(20.dp),
                    color = MaterialTheme.colorScheme.onPrimary,
                    strokeWidth = 2.dp
                )
            } else {
                Text(stringResource(R.string.setup_verify_connection))
            }
        }
    }
}

@Composable
private fun TokenStep(
    token: String,
    isLoading: Boolean,
    error: String?,
    serverName: String?,
    onTokenChange: (String) -> Unit,
    onVerifyToken: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Icon(
            imageVector = Icons.Default.Key,
            contentDescription = null,
            modifier = Modifier.size(64.dp),
            tint = MaterialTheme.colorScheme.primary
        )

        Spacer(modifier = Modifier.height(16.dp))

        if (serverName != null) {
            Card(
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.primaryContainer
                )
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Icon(
                        Icons.Default.Check,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "Conectado a $serverName",
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(24.dp))

        Text(
            text = stringResource(R.string.setup_token_description),
            style = MaterialTheme.typography.bodyLarge,
            textAlign = TextAlign.Center,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        Spacer(modifier = Modifier.height(32.dp))

        OutlinedTextField(
            value = token,
            onValueChange = onTokenChange,
            label = { Text(stringResource(R.string.setup_token_label)) },
            placeholder = { Text(stringResource(R.string.setup_token_placeholder)) },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.Password,
                imeAction = ImeAction.Done
            ),
            isError = error != null,
            supportingText = error?.let { { Text(it, color = MaterialTheme.colorScheme.error) } }
        )

        Spacer(modifier = Modifier.height(24.dp))

        Button(
            onClick = onVerifyToken,
            modifier = Modifier.fillMaxWidth(),
            enabled = token.isNotBlank() && !isLoading
        ) {
            if (isLoading) {
                CircularProgressIndicator(
                    modifier = Modifier.size(20.dp),
                    color = MaterialTheme.colorScheme.onPrimary,
                    strokeWidth = 2.dp
                )
            } else {
                Text(stringResource(R.string.setup_connect))
            }
        }
    }
}
