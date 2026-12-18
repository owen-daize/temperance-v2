package com.temperance.app.ui

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build as AndroidBuild
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Dashboard
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.navigation.NavDestination.Companion.hierarchy
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.temperance.app.TemperanceApplication
import com.temperance.app.service.TemperanceMonitorService
import com.temperance.app.ui.components.TemperanceBrandBar
import com.temperance.app.ui.screens.DashboardScreen
import com.temperance.app.ui.screens.ExemptAppsScreen
import com.temperance.app.ui.screens.SetupScreen
import com.temperance.app.ui.theme.Gold
import com.temperance.app.ui.theme.GoldDim
import com.temperance.app.ui.theme.Gray
import com.temperance.app.ui.theme.Navy600
import com.temperance.app.ui.theme.Navy850
import com.temperance.app.ui.theme.TemperanceTheme

/**
 * Temperance v2 Main Activity — Sleek 3-tab Compose interface matching
 * the desktop app and website:
 *   Overview | Exempt Apps | Setup
 */
class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)

        // Foreground activity launch is always allowed to start the monitor FGS (recovers from
        // any prior Android 12–15 background start restriction).
        if (!TemperanceMonitorService.isRunning) {
            try {
                val svc = Intent(this, TemperanceMonitorService::class.java)
                if (AndroidBuild.VERSION.SDK_INT >= AndroidBuild.VERSION_CODES.O) {
                    startForegroundService(svc)
                } else {
                    startService(svc)
                }
            } catch (_: Exception) {}
        }

        // Request POST_NOTIFICATIONS on Android 13+ so the foreground monitor notification is visible
        if (AndroidBuild.VERSION.SDK_INT >= AndroidBuild.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                ActivityCompat.requestPermissions(
                    this,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    100,
                )
            }
        }

        setContent {
            val app = TemperanceApplication.instance
            TemperanceTheme(themeMode = app.config.themeMode.ifBlank { "dark" }) {
                Surface(modifier = Modifier.fillMaxSize()) {
                    TemperanceV2App(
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
            startActivity(
                Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")),
            )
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
    val icon: ImageVector,
)

private val v2NavItems = listOf(
    NavItem("overview", "Overview", Icons.Filled.Dashboard),
    NavItem("exemptions", "Exempt Apps", Icons.Filled.Shield),
    NavItem("setup", "Setup", Icons.Filled.Settings),
)

@Composable
private fun TemperanceV2App(
    onOpenOverlaySettings: () -> Unit,
    onOpenAccessibilitySettings: () -> Unit,
    onOpenUsageAccessSettings: () -> Unit,
    onOpenDeviceAdminSettings: () -> Unit,
) {
    val app = TemperanceApplication.instance
    val nav = rememberNavController()
    val backStack by nav.currentBackStackEntryAsState()
    val currentDest = backStack?.destination

    var isStopped by remember {
        mutableStateOf(app.config.v2StoppedByUser)
    }

    var setupComplete by rememberSaveable { mutableStateOf(app.config.tutorialCompleted) }

    if (!setupComplete) {
        Box(
            Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .imePadding(),
        ) {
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
        }
        return
    }

    Scaffold(
        topBar = { TemperanceBrandBar(isStopped = isStopped) },
        bottomBar = {
            Column {
                HorizontalDivider(color = Navy600, thickness = 1.dp)
                NavigationBar(containerColor = Navy850) {
                    v2NavItems.forEach { item ->
                        val selected = currentDest?.hierarchy?.any { it.route == item.route } == true
                        NavigationBarItem(
                            icon = { Icon(item.icon, contentDescription = item.label) },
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
                                selectedIconColor = Gold,
                                selectedTextColor = Gold,
                                unselectedIconColor = Gray,
                                unselectedTextColor = Gray,
                                indicatorColor = GoldDim,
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
            }
        },
    ) { innerPadding ->
        Column(Modifier.padding(innerPadding)) {
            NavHost(navController = nav, startDestination = "overview") {
                composable("overview") {
                    DashboardScreen(
                        app = app,
                        isStopped = isStopped,
                        onStoppedChanged = { isStopped = it },
                        onGoToSetup = {
                            nav.navigate("setup") {
                                popUpTo(nav.graph.findStartDestination().id) { saveState = true }
                                launchSingleTop = true
                                restoreState = true
                            }
                        },
                    )
                }
                composable("exemptions") {
                    ExemptAppsScreen(app = app)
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
