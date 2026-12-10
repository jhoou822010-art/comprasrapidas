package com.andremote.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Keyboard
import androidx.compose.material.icons.filled.Mouse
import androidx.compose.material.icons.filled.MusicNote
import androidx.compose.material.icons.filled.PowerSettingsNew
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Slideshow
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.andremote.app.MainActivity
import com.andremote.app.ui.MainViewModel
import com.andremote.core.client.ConnState
import com.andremote.core.client.PairedServer

private enum class Tab(val label: String) { MOUSE("Mouse"), KEYBOARD("Teclado"), MEDIA("Mídia"), SLIDES("Slides"), SETTINGS("Ajustes") }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ControlScreen(vm: MainViewModel, activity: MainActivity, state: ConnState, server: PairedServer) {
    val settings by vm.settings.collectAsStateWithLifecycle()
    var tab by rememberSaveable { mutableIntStateOf(0) }
    val current = Tab.entries[tab]
    val connected = state is ConnState.Connected

    val view = LocalView.current
    DisposableEffect(settings.keepScreenOn) {
        view.keepScreenOn = settings.keepScreenOn
        onDispose { view.keepScreenOn = false }
    }
    DisposableEffect(current) {
        activity.presentationVisible = current == Tab.SLIDES
        onDispose { activity.presentationVisible = false }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(10.dp).clip(CircleShape).background(if (connected) Color(0xFF2ECC71) else Color(0xFFF39C12)))
                        Spacer(Modifier.width(10.dp))
                        Column {
                            Text(server.name, style = MaterialTheme.typography.titleMedium)
                            Text(
                                if (connected) "Conectado" else statusText(state),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                },
                actions = { IconButton(onClick = vm::disconnect) { Icon(Icons.Filled.PowerSettingsNew, "Desconectar") } },
            )
        },
        bottomBar = {
            NavigationBar {
                Tab.entries.forEachIndexed { i, t ->
                    NavigationBarItem(
                        selected = i == tab,
                        onClick = { tab = i },
                        icon = {
                            Icon(
                                when (t) {
                                    Tab.MOUSE -> Icons.Filled.Mouse
                                    Tab.KEYBOARD -> Icons.Filled.Keyboard
                                    Tab.MEDIA -> Icons.Filled.MusicNote
                                    Tab.SLIDES -> Icons.Filled.Slideshow
                                    Tab.SETTINGS -> Icons.Filled.Settings
                                },
                                contentDescription = t.label,
                            )
                        },
                        label = { Text(t.label) },
                    )
                }
            }
        },
    ) { pad ->
        Column(Modifier.fillMaxSize().padding(pad)) {
            if (!connected) {
                Surface(color = MaterialTheme.colorScheme.tertiaryContainer, modifier = Modifier.fillMaxWidth()) {
                    Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                        Spacer(Modifier.width(12.dp))
                        Text("Conexão perdida. ${statusText(state)} Os comandos não são enviados até voltar.")
                    }
                }
            }
            Box(Modifier.weight(1f).fillMaxWidth()) {
                when (current) {
                    Tab.MOUSE -> TouchpadScreen(vm, settings)
                    Tab.KEYBOARD -> KeyboardScreen(vm, settings)
                    Tab.MEDIA -> MediaScreen(vm, settings)
                    Tab.SLIDES -> PresentationScreen(vm, settings)
                    Tab.SETTINGS -> SettingsScreen(vm, server, onBack = null)
                }
            }
        }
    }
}
