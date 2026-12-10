package com.andremote.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Computer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.andremote.app.BuildConfig
import com.andremote.app.data.AppSettings
import com.andremote.app.data.ThemeMode
import com.andremote.app.ui.MainViewModel
import com.andremote.core.client.PairedServer
import com.andremote.core.protocol.Protocol
import com.andremote.core.security.Crypto
import java.text.DateFormat
import java.util.Date

/** Configurações. Com [onBack] nulo, é a aba "Ajustes" da tela de controle. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(vm: MainViewModel, server: PairedServer?, onBack: (() -> Unit)?) {
    val s by vm.settings.collectAsStateWithLifecycle()
    val servers by vm.servers.collectAsStateWithLifecycle()
    var forgetting by remember { mutableStateOf<PairedServer?>(null) }

    val content = @Composable { mod: Modifier ->
        Column(mod.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Header("Mouse")
            SliderRow("Sensibilidade", s.sensitivity, 0.3f..3f) { v -> vm.updateSettings { it.copy(sensitivity = v) } }
            SwitchRow("Aceleração (movimentos rápidos vão mais longe)", s.acceleration) { v -> vm.updateSettings { it.copy(acceleration = v) } }
            SliderRow("Velocidade da rolagem", s.scrollSpeed, 0.3f..3f) { v -> vm.updateSettings { it.copy(scrollSpeed = v) } }
            SwitchRow("Inverter rolagem", s.invertScroll) { v -> vm.updateSettings { it.copy(invertScroll = v) } }
            SwitchRow("Vibrar ao clicar", s.haptics) { v -> vm.updateSettings { it.copy(haptics = v) } }

            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            Header("Aparência")
            ThemeSelector(s) { m -> vm.updateSettings { it.copy(theme = m) } }
            SwitchRow("Manter a tela ligada enquanto conectado", s.keepScreenOn) { v -> vm.updateSettings { it.copy(keepScreenOn = v) } }

            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            Header("Inicialização e conexão")
            SwitchRow("Conectar ao último computador ao abrir o app", s.connectOnStart) { v -> vm.updateSettings { it.copy(connectOnStart = v) } }
            SwitchRow("Reconectar automaticamente se a conexão cair", s.autoReconnect) { v -> vm.updateSettings { it.copy(autoReconnect = v) } }

            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            Header("Computadores pareados")
            if (servers.isEmpty()) Text("Nenhum computador pareado.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            servers.forEach { p ->
                Card(Modifier.fillMaxWidth()) {
                    Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Filled.Computer, null)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(p.name, style = MaterialTheme.typography.titleSmall)
                            Text("${p.host}:${p.port} · pareado em ${DateFormat.getDateInstance().format(Date(p.pairedAt))}", style = MaterialTheme.typography.bodySmall)
                            Text("Certificado: ${Crypto.hex(p.fingerprint).take(16).chunked(4).joinToString(" ")}…", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        TextButton(onClick = { forgetting = p }) { Text("Esquecer") }
                    }
                }
            }

            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            Header("Segurança e desconexão")
            Text(
                "A comunicação é criptografada (TLS) e só funciona na rede local. Cada computador guarda uma chave própria " +
                    "deste celular; ao \"Esquecer\", o computador também remove este celular. No computador, você pode remover " +
                    "dispositivos em \"Dispositivos pareados\".",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (server != null) {
                OutlinedButton(onClick = vm::disconnect, modifier = Modifier.fillMaxWidth()) { Text("Desconectar de ${server.name}") }
            }
            Spacer(Modifier.height(8.dp))
            Text(
                "AND Remote ${BuildConfig.VERSION_NAME} · protocolo v${Protocol.VERSION}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }

    if (onBack == null) {
        content(Modifier.fillMaxSize())
    } else {
        Scaffold(topBar = {
            TopAppBar(
                title = { Text("Configurações") },
                navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Voltar") } },
            )
        }) { pad -> content(Modifier.fillMaxSize().padding(pad)) }
    }

    forgetting?.let { p ->
        AlertDialog(
            onDismissRequest = { forgetting = null },
            title = { Text("Esquecer ${p.name}?") },
            text = { Text("Este celular deixará de controlar esse computador. Para voltar a usar, será preciso parear de novo.") },
            confirmButton = { TextButton(onClick = { vm.forget(p.serverId); forgetting = null }) { Text("Esquecer") } },
            dismissButton = { TextButton(onClick = { forgetting = null }) { Text("Cancelar") } },
        )
    }
}

@Composable
private fun Header(text: String) = Text(text, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)

@Composable
private fun SwitchRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

@Composable
private fun SliderRow(label: String, value: Float, range: ClosedFloatingPointRange<Float>, onChange: (Float) -> Unit) {
    Column {
        Text("$label: ${"%.1f".format(value)}×", style = MaterialTheme.typography.bodyMedium)
        Slider(value = value, onValueChange = onChange, valueRange = range)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ThemeSelector(s: AppSettings, onSelect: (ThemeMode) -> Unit) {
    val options = listOf(ThemeMode.SYSTEM to "Sistema", ThemeMode.LIGHT to "Claro", ThemeMode.DARK to "Escuro")
    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
        options.forEachIndexed { i, (mode, label) ->
            SegmentedButton(
                selected = s.theme == mode,
                onClick = { onSelect(mode) },
                shape = SegmentedButtonDefaults.itemShape(i, options.size),
            ) { Text(label) }
        }
    }
}
