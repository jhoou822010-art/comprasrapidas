package com.andremote.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.andremote.app.MainActivity
import com.andremote.app.ui.screens.ControlScreen
import com.andremote.app.ui.screens.HomeScreen
import com.andremote.app.ui.screens.PairingDialogs
import com.andremote.app.ui.screens.SettingsScreen
import com.andremote.app.ui.theme.AndRemoteTheme
import com.andremote.core.client.ConnState

@Composable
fun AndRemoteRoot(vm: MainViewModel, activity: MainActivity) {
    val settings by vm.settings.collectAsStateWithLifecycle()
    AndRemoteTheme(settings.theme) {
        val state by vm.state.collectAsStateWithLifecycle()
        val snackbar = remember { SnackbarHostState() }
        var showSettings by rememberSaveable { mutableStateOf(false) }

        LaunchedEffect(Unit) { vm.autoConnectOnce() }
        LaunchedEffect(Unit) { vm.notices.collect { snackbar.showSnackbar(it) } }

        val server = when (val s = state) {
            is ConnState.Connected -> s.server
            is ConnState.Reconnecting -> s.server
            else -> null
        }

        Box(Modifier.fillMaxSize()) {
            when {
                server != null -> ControlScreen(vm, activity, state, server)
                showSettings -> {
                    BackHandler { showSettings = false }
                    SettingsScreen(vm, server = null, onBack = { showSettings = false })
                }
                else -> HomeScreen(vm, state, onOpenSettings = { showSettings = true })
            }
            PairingDialogs(vm, state)
            SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter))
        }
    }
}
