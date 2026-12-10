package com.andremote.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Computer
import androidx.compose.material.icons.filled.Error
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.WifiOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.andremote.app.ui.MainViewModel
import com.andremote.core.client.ConnState

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(vm: MainViewModel, state: ConnState, onOpenSettings: () -> Unit) {
    val servers by vm.servers.collectAsStateWithLifecycle()
    val found by vm.discovered.collectAsStateWithLifecycle()
    val scanning by vm.scanning.collectAsStateWithLifecycle()
    val discoveryError by vm.discoveryError.collectAsStateWithLifecycle()
    val wifi by vm.wifi.collectAsStateWithLifecycle()
    var manual by rememberSaveable { mutableStateOf(false) }
    val pairedIds = servers.map { it.serverId }.toSet()
    val newPcs = found.filter { it.serverId !in pairedIds }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("AND Remote", fontWeight = FontWeight.SemiBold) },
                actions = { IconButton(onClick = onOpenSettings) { Icon(Icons.Filled.Settings, "Configurações") } },
            )
        },
    ) { pad ->
        LazyColumn(
            Modifier.fillMaxSize().padding(pad).padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 8.dp)) {
                    Logo(64.dp)
                    Spacer(Modifier.width(16.dp))
                    Column {
                        Text("Controle o computador pelo Wi-Fi", style = MaterialTheme.typography.titleMedium)
                        Text(statusText(state), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            if (wifi == null) item { InfoCard(Icons.Filled.WifiOff, "Sem Wi-Fi", "Conecte o celular à mesma rede Wi-Fi do computador.") }
            if (state is ConnState.Failed) item {
                InfoCard(Icons.Filled.Error, "Não conectado", state.message, error = true) {
                    state.server?.let { s -> Button(onClick = { vm.connect(s) }) { Text("Tentar de novo") } }
                }
            }
            if (state is ConnState.Connecting) item {
                Card(Modifier.fillMaxWidth()) {
                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 3.dp)
                        Spacer(Modifier.width(16.dp))
                        Text("Conectando a ${state.label}…", Modifier.weight(1f))
                        TextButton(onClick = vm::cancel) { Text("Cancelar") }
                    }
                }
            }

            if (servers.isNotEmpty()) {
                item { Section("Meus computadores") }
                items(servers, key = { it.serverId }) { s ->
                    val online = found.any { it.serverId == s.serverId }
                    PcRow(s.name, if (online) "Disponível na rede" else "Último endereço: ${s.host}", online) {
                        Button(onClick = { vm.connect(s) }, enabled = state !is ConnState.Connecting) { Text("Conectar") }
                    }
                }
            }

            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Section("Encontrados na rede", Modifier.weight(1f))
                    if (scanning) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                    IconButton(onClick = vm::rescan) { Icon(Icons.Filled.Refresh, "Procurar de novo") }
                }
            }
            if (newPcs.isEmpty()) item {
                Text(
                    discoveryError ?: "Procurando computadores com o AND Remote Desktop aberto… " +
                        "No computador, clique no ícone do AND Remote e escolha \"Parear novo dispositivo\".",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            items(newPcs, key = { "new-" + it.serverId }) { pc ->
                PcRow(pc.name, "${pc.host}:${pc.port}", true) {
                    FilledTonalButton(onClick = { vm.pair(pc.endpoint()) }, enabled = state !is ConnState.Connecting) { Text("Parear") }
                }
            }
            item {
                OutlinedButton(onClick = { manual = true }, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Filled.Add, null)
                    Spacer(Modifier.width(8.dp))
                    Text("Conectar por IP")
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }

    if (manual) ManualDialog(onDismiss = { manual = false }) { host, port ->
        manual = false
        vm.connectManual(host, port)
    }
}

fun statusText(s: ConnState): String = when (s) {
    ConnState.Idle -> "Desconectado"
    is ConnState.Connecting -> "Conectando…"
    is ConnState.AwaitingCode -> "Pareando com ${s.serverName}"
    is ConnState.AwaitingApproval -> "Aguardando autorização no computador"
    is ConnState.Connected -> "Conectado a ${s.server.name}"
    is ConnState.Reconnecting -> "Reconectando (tentativa ${s.attempt})…"
    is ConnState.Failed -> "Desconectado"
}

@Composable
private fun Section(text: String, modifier: Modifier = Modifier) {
    Text(text, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary, modifier = modifier.padding(top = 8.dp))
}

@Composable
private fun PcRow(title: String, subtitle: String, online: Boolean, action: @Composable () -> Unit) {
    Card(Modifier.fillMaxWidth()) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Filled.Computer, null, tint = if (online) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.width(16.dp))
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            action()
        }
    }
}

@Composable
fun InfoCard(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    text: String,
    error: Boolean = false,
    action: (@Composable () -> Unit)? = null,
) {
    Card(
        Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = if (error) MaterialTheme.colorScheme.errorContainer else MaterialTheme.colorScheme.secondaryContainer,
        ),
    ) {
        Row(Modifier.padding(16.dp)) {
            Icon(icon, null)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleSmall)
                Text(text, style = MaterialTheme.typography.bodyMedium)
                if (action != null) {
                    Spacer(Modifier.height(8.dp))
                    action()
                }
            }
        }
    }
}

@Composable
private fun ManualDialog(onDismiss: () -> Unit, onConnect: (String, Int) -> Unit) {
    var host by rememberSaveable { mutableStateOf("") }
    var port by rememberSaveable { mutableStateOf(MainViewModel.DEFAULT_PORT.toString()) }
    val portValue = port.toIntOrNull()
    val hostOk = host.trim().matches(Regex("^[0-9A-Za-z.:\\-]{3,64}$"))
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Conectar por IP") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("O endereço aparece no menu do ícone do AND Remote no computador (ex.: 192.168.0.10).")
                OutlinedTextField(host, { host = it }, label = { Text("Endereço IP") }, singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
                OutlinedTextField(port, { port = it.filter(Char::isDigit).take(5) }, label = { Text("Porta") }, singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
            }
        },
        confirmButton = {
            TextButton(onClick = { onConnect(host, portValue!!) }, enabled = hostOk && portValue != null && portValue in 1..65535) { Text("Conectar") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } },
    )
}
