package br.com.openmonetis.companion.ui.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import br.com.openmonetis.companion.ui.screens.history.HistoryScreen
import br.com.openmonetis.companion.ui.screens.home.HomeScreen
import br.com.openmonetis.companion.ui.screens.logs.LogsScreen
import br.com.openmonetis.companion.ui.screens.settings.SettingsScreen
import br.com.openmonetis.companion.ui.screens.settings.keywords.KeywordsSettingsScreen
import br.com.openmonetis.companion.ui.screens.setup.SetupScreen
import br.com.openmonetis.companion.ui.screens.setup.SetupViewModel
import br.com.openmonetis.companion.web.WebAppController
import br.com.openmonetis.companion.web.WebAppScreen
import kotlinx.coroutines.flow.Flow

sealed class Screen(val route: String) {
    data object Setup : Screen("setup")
    /** Interface completa do OpenMonetis (WebView). */
    data object Web : Screen("web")
    /** Captura de notificações (tela inicial do antigo Companion). */
    data object Capture : Screen("capture")
    data object History : Screen("history")
    data object Settings : Screen("settings")
    data object KeywordsSettings : Screen("keywords_settings")
    data object Logs : Screen("logs")
}

@Composable
fun AppNavigation(
    webController: WebAppController,
    navigationRequests: Flow<String>,
    offline: Boolean,
    onRetry: () -> Unit,
    showCapturePrompt: Boolean,
    onCapturePromptConfirm: () -> Unit,
    onCapturePromptDismiss: () -> Unit,
    onExit: () -> Unit,
    onDisconnected: () -> Unit
) {
    val navController = rememberNavController()
    val setupViewModel: SetupViewModel = hiltViewModel()
    val isConfigured by setupViewModel.isConfigured.collectAsState()

    val startDestination = if (isConfigured) Screen.Web.route else Screen.Setup.route

    LaunchedEffect(navController) {
        navigationRequests.collect { route ->
            val current = navController.currentDestination?.route
            if (current == null || current == Screen.Setup.route || current == route) return@collect
            if (route == Screen.Web.route) {
                navController.popBackStack(Screen.Web.route, inclusive = false)
            } else {
                navController.navigate(route) { launchSingleTop = true }
            }
        }
    }

    NavHost(
        navController = navController,
        startDestination = startDestination
    ) {
        composable(Screen.Setup.route) {
            SetupScreen(
                onSetupComplete = {
                    navController.navigate(Screen.Web.route) {
                        popUpTo(Screen.Setup.route) { inclusive = true }
                    }
                }
            )
        }

        composable(Screen.Web.route) {
            WebAppScreen(
                controller = webController,
                offline = offline,
                onRetry = onRetry,
                showCapturePrompt = showCapturePrompt,
                onCapturePromptConfirm = onCapturePromptConfirm,
                onCapturePromptDismiss = onCapturePromptDismiss,
                onExit = onExit
            )
        }

        composable(Screen.Capture.route) {
            HomeScreen(
                onNavigateBack = { navController.popBackStack() },
                onNavigateToSettings = {
                    navController.navigate(Screen.Settings.route)
                },
                onNavigateToKeywords = {
                    navController.navigate(Screen.KeywordsSettings.route)
                },
                onNavigateToLogs = {
                    navController.navigate(Screen.Logs.route)
                }
            )
        }

        composable(Screen.History.route) {
            HistoryScreen(
                onNavigateBack = {
                    navController.popBackStack()
                }
            )
        }

        composable(Screen.Settings.route) {
            SettingsScreen(
                onNavigateBack = {
                    navController.popBackStack()
                },
                onDisconnected = {
                    onDisconnected()
                    navController.navigate(Screen.Setup.route) {
                        popUpTo(0) { inclusive = true }
                    }
                }
            )
        }

        composable(Screen.KeywordsSettings.route) {
            KeywordsSettingsScreen(
                onNavigateBack = {
                    navController.popBackStack()
                }
            )
        }

        composable(Screen.Logs.route) {
            LogsScreen(
                onNavigateBack = {
                    navController.popBackStack()
                }
            )
        }
    }
}
