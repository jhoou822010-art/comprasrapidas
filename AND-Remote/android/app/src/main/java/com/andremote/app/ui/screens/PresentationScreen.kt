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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Fullscreen
import androidx.compose.material.icons.filled.FullscreenExit
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.Button
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.andremote.app.data.AppSettings
import com.andremote.app.ui.MainViewModel

/** Apresentação: PageDown/PageUp, F5 e Esc (PowerPoint, LibreOffice Impress, Google Slides, leitores de PDF). */
@Composable
fun PresentationScreen(vm: MainViewModel, settings: AppSettings) {
    val haptic = rememberHaptic(settings.haptics)
    fun send(a: String) { haptic(true); vm.controller.presentation(a) }
    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Button(onClick = { send("next") }, modifier = Modifier.fillMaxWidth().weight(1f), shape = RoundedCornerShape(24.dp)) {
            Text("Próximo slide", style = MaterialTheme.typography.headlineSmall)
            Spacer(Modifier.width(8.dp))
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, Modifier.size(40.dp))
        }
        FilledTonalButton(onClick = { send("prev") }, modifier = Modifier.fillMaxWidth().height(96.dp), shape = RoundedCornerShape(24.dp)) {
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, null, Modifier.size(32.dp))
            Spacer(Modifier.width(8.dp))
            Text("Slide anterior", style = MaterialTheme.typography.titleLarge)
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedButton(onClick = { send("start") }, modifier = Modifier.weight(1f).height(64.dp)) {
                Icon(Icons.Filled.Fullscreen, null)
                Spacer(Modifier.width(6.dp))
                Text("Iniciar (F5)")
            }
            OutlinedButton(onClick = { send("end") }, modifier = Modifier.weight(1f).height(64.dp)) {
                Icon(Icons.Filled.FullscreenExit, null)
                Spacer(Modifier.width(6.dp))
                Text("Sair (Esc)")
            }
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("Usar os botões de volume do celular para passar os slides", Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
            Switch(checked = settings.volumeKeysForSlides, onCheckedChange = { on -> vm.updateSettings { it.copy(volumeKeysForSlides = on) } })
        }
    }
}
