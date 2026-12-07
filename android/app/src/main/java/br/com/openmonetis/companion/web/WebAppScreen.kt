package br.com.openmonetis.companion.web

import android.view.ViewGroup
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import br.com.openmonetis.companion.R

/** Tela principal: a interface completa do OpenMonetis dentro do app. */
@Composable
fun WebAppScreen(
    controller: WebAppController,
    offline: Boolean,
    onRetry: () -> Unit,
    showCapturePrompt: Boolean,
    onCapturePromptConfirm: () -> Unit,
    onCapturePromptDismiss: () -> Unit,
    onExit: () -> Unit
) {
    LaunchedEffect(controller) {
        if (controller.needsInitialLoad) controller.loadServer()
    }

    BackHandler {
        if (controller.webView.canGoBack()) controller.webView.goBack() else onExit()
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
    ) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = {
                controller.webView.apply {
                    (parent as? ViewGroup)?.removeView(this)
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                }
            }
        )

        if (offline) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(MaterialTheme.colorScheme.background)
                    .padding(32.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(
                    text = stringResource(R.string.web_offline_title),
                    style = MaterialTheme.typography.titleLarge,
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(12.dp))
                Text(
                    text = stringResource(R.string.web_offline_message),
                    style = MaterialTheme.typography.bodyMedium,
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(24.dp))
                Button(onClick = onRetry) { Text(stringResource(R.string.web_retry)) }
            }
        }
    }

    if (showCapturePrompt) {
        AlertDialog(
            onDismissRequest = onCapturePromptDismiss,
            title = { Text(stringResource(R.string.capture_prompt_title)) },
            text = { Text(stringResource(R.string.capture_prompt_message)) },
            confirmButton = {
                TextButton(onClick = onCapturePromptConfirm) {
                    Text(stringResource(R.string.capture_prompt_confirm))
                }
            },
            dismissButton = {
                TextButton(onClick = onCapturePromptDismiss) {
                    Text(stringResource(R.string.capture_prompt_dismiss))
                }
            }
        )
    }
}
