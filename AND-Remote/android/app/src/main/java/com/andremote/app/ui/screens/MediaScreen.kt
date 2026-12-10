package com.andremote.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.SkipPrevious
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.automirrored.filled.VolumeDown
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.andremote.app.data.AppSettings
import com.andremote.app.ui.MainViewModel

/** Controle multimídia: usa as teclas de mídia do Windows (funciona com o player que estiver tocando). */
@Composable
fun MediaScreen(vm: MainViewModel, settings: AppSettings) {
    val haptic = rememberHaptic(settings.haptics)
    fun send(a: String) { haptic(false); vm.controller.media(a) }
    Column(
        Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(32.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("Volume", style = MaterialTheme.typography.titleMedium)
        Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
            Round(Icons.AutoMirrored.Filled.VolumeDown, "Diminuir volume", 72.dp) { send("vol_down") }
            Round(Icons.AutoMirrored.Filled.VolumeOff, "Silenciar", 72.dp) { send("mute") }
            Round(Icons.AutoMirrored.Filled.VolumeUp, "Aumentar volume", 72.dp) { send("vol_up") }
        }
        Text("Reprodução", style = MaterialTheme.typography.titleMedium)
        Row(horizontalArrangement = Arrangement.spacedBy(20.dp), verticalAlignment = Alignment.CenterVertically) {
            Round(Icons.Filled.SkipPrevious, "Faixa anterior", 72.dp) { send("prev") }
            FilledIconButton(onClick = { send("play_pause") }, modifier = Modifier.size(96.dp), shape = CircleShape) {
                Icon(Icons.Filled.PlayArrow, "Play/Pause", Modifier.size(48.dp))
            }
            Round(Icons.Filled.SkipNext, "Próxima faixa", 72.dp) { send("next") }
        }
        Round(Icons.Filled.Stop, "Parar", 56.dp) { send("stop") }
        Text(
            "Play/Pause alterna entre tocar e pausar.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun Round(icon: ImageVector, label: String, size: Dp, onClick: () -> Unit) {
    FilledTonalIconButton(onClick = onClick, modifier = Modifier.size(size), shape = RoundedCornerShape(size / 2)) {
        Icon(icon, label, Modifier.size(size / 2))
    }
}
