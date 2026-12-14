package com.temperance.app.ui

import android.content.Intent
import android.net.Uri
import android.os.Build as AndroidBuild
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.Dashboard
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.navigation.NavDestination.Companion.hierarchy
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.temperance.app.TemperanceApplication
import com.temperance.app.ui.screens.AppsScreen
import com.temperance.app.ui.screens.BlockingScreen
import com.temperance.app.ui.screens.ChallengesScreen
import com.temperance.app.ui.screens.DashboardScreen
import com.temperance.app.ui.screens.MonitorScreen
import com.temperance.app.ui.screens.MoreScreen
import com.temperance.app.ui.screens.NotificationsScreen
import com.temperance.app.ui.screens.ScheduleScreen
import com.temperance.app.ui.screens.SettingsScreen
import com.temperance.app.ui.screens.SetupScreen
import com.temperance.app.ui.screens.StatisticsScreen
import com.temperance.app.ui.theme.TemperanceTheme

/**
 * Single-activity Compose host. Five bottom-nav tabs:
 *   Dashboard | Blocking | Schedule | Monitor | More
 *
 * "More" opens a hub with: Apps, Notifications, Statistics, Settings.
 * Setup is shown as a full-screen modal on first launch, then accessible
 * from Settings.
 */
class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            val app = TemperanceApplication.instance
            TemperanceTheme(themeMode = app.config.themeMode) {
                Surface(modifier = Modifier.fillMaxSize()) {
                    TemperanceApp(
                        onOpenOverlaySettings = ::openOverlaySettings,
                        onOpenAccessibilitySettings = ::openAccessibilitySettings,
                        onOpenUsageAccessSettings = ::openUsageAccessSettings,
                        onOpenDeviceAdminSettings = ::openDeviceAdminSettings,
                    )
                }
            }
        }
    }

    private fun openOverlaySettings() {
        if (AndroidBuild.VERSION.SDK_INT >= AndroidBuild.VERSION_CODES.M) {
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")))
        }
    }

    private fun openAccessibilitySettings() {
        startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
    }

    private fun openUsageAccessSettings() {
        startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
    }

    private fun openDeviceAdminSettings() {
        startActivity(Intent(Settings.ACTION_SECURITY_SETTINGS))
    }
}

private data class NavItem(
    val route: String,
    val label: String,
    val icon: androidx.compose.ui.graphics.vector.ImageVector,
)

private val baseNavItems = listOf(
    NavItem("dashboard", "Dashboard", Icons.Filled.Dashboard),
    NavItem("blocking",  "Blocking",  Icons.Filled.Block),
    NavItem("schedule",  "Schedule",  Icons.Filled.Schedule),
    NavItem("monitor",   "Monitor",   Icons.Filled.Visibility),
    NavItem("more",      "More",      Icons.Filled.MoreHoriz),
)

private val challengeNavItem = NavItem("challenges", "Challenges", Icons.Filled.Lock)

@Composable
private fun TemperanceApp(
    onOpenOverlaySettings: () -> Unit,
    onOpenAccessibilitySettings: () -> Unit,
    onOpenUsageAccessSettings: () -> Unit,
    onOpenDeviceAdminSettings: () -> Unit,
) {
    val app = TemperanceApplication.instance
    val nav = rememberNavController()
    val backStack by nav.currentBackStackEntryAsState()
    val currentDest = backStack?.destination

    // Dynamic nav: show Challenges tab when challenge layer is on
    var challengeLayerVisible by remember { mutableStateOf(app.config.challengeLayerEnabled) }
    // Refresh when navigating between screens
    LaunchedEffect(currentDest?.route) {
        challengeLayerVisible = app.config.challengeLayerEnabled
    }
    val navItems = remember(challengeLayerVisible) {
        buildList {
            addAll(baseNavItems.dropLast(1)) // Dashboard, Blocking, Schedule, Monitor
            if (challengeLayerVisible) add(challengeNavItem)
            add(baseNavItems.last()) // More
        }
    }

    // First-launch: show setup instead of main nav
    var setupComplete by rememberSaveable { mutableStateOf(app.config.tutorialCompleted) }

    if (!setupComplete) {
        SetupScreen(
            app = app,
            onOpenOverlaySettings = onOpenOverlaySettings,
            onOpenAccessibilitySettings = onOpenAccessibilitySettings,
            onOpenUsageAccessSettings = onOpenUsageAccessSettings,
            onOpenDeviceAdminSettings = onOpenDeviceAdminSettings,
            onSetupFinished = {
                app.config.tutorialCompleted = true
                setupComplete = true
            },
        )
        return
    }

    Scaffold(
        bottomBar = {
            NavigationBar(
                containerColor = MaterialTheme.colorScheme.surface,
            ) {
                navItems.forEach { item ->
                    val selected = currentDest?.hierarchy?.any { it.route == item.route } == true
                    NavigationBarItem(
                        icon = { Icon(item.icon, contentDescription = null) },
                        label = {
                            Text(
                                item.label,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                style = MaterialTheme.typography.labelSmall,
                            )
                        },
                        selected = selected,
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = MaterialTheme.colorScheme.primary,
                            selectedTextColor = MaterialTheme.colorScheme.primary,
                            indicatorColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.3f),
                        ),
                        onClick = {
                            nav.navigate(item.route) {
                                popUpTo(nav.graph.findStartDestination().id) { saveState = true }
                                launchSingleTop = true
                                restoreState = true
                            }
                        },
                    )
                }
            }
        },
    ) { innerPadding ->
        Column(Modifier.padding(innerPadding)) {
            NavHost(navController = nav, startDestination = "dashboard") {
                composable("dashboard") { DashboardScreen(app) }
                composable("blocking") {
                    BlockingScreen(app, onChallengeLayerChanged = { on ->
                        challengeLayerVisible = on
                    })
                }
                composable("schedule")  { ScheduleScreen(app) }
                composable("monitor")   { MonitorScreen(app) }
                composable("more") {
                    MoreScreen(onNavigate = { route ->
                        nav.navigate(route) { launchSingleTop = true }
                    })
                }
                composable("challenges") { ChallengesScreen(app) }
                // Sub-screens from More menu (no bottom bar highlight, but bar still visible)
                composable("apps")           { AppsScreen(app) }
                composable("notifications")  { NotificationsScreen(app) }
                composable("statistics")     { StatisticsScreen(app) }
                composable("settings") {
                    SettingsScreen(
                        app = app,
                        onOpenOverlaySettings = onOpenOverlaySettings,
                        onOpenAccessibilitySettings = onOpenAccessibilitySettings,
                        onOpenUsageAccessSettings = onOpenUsageAccessSettings,
                        onOpenDeviceAdminSettings = onOpenDeviceAdminSettings,
                    )
                }
                composable("setup") {
                    SetupScreen(
                        app = app,
                        onOpenOverlaySettings = onOpenOverlaySettings,
                        onOpenAccessibilitySettings = onOpenAccessibilitySettings,
                        onOpenUsageAccessSettings = onOpenUsageAccessSettings,
                        onOpenDeviceAdminSettings = onOpenDeviceAdminSettings,
                    )
                }
            }
        }
    }
}

