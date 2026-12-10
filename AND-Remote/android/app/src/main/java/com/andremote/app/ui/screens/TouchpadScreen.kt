package com.andremote.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.andremote.app.data.AppSettings
import com.andremote.app.ui.MainViewModel
import com.andremote.core.client.InputMath
import com.andremote.core.client.RemoteController.Button

/**
 * Touchpad em tela cheia:
 * - 1 dedo arrastando: move o cursor; toque rápido: clique esquerdo (dois toques seguidos = clique duplo).
 * - 2 dedos: toque = clique direito; arrastar = rolagem vertical e horizontal.
 * - Tocar e segurar: segura o botão esquerdo para arrastar; soltar o dedo solta o botão.
 */
@Composable
fun TouchpadScreen(vm: MainViewModel, settings: AppSettings) {
    val ctl = vm.controller
    val haptic by rememberUpdatedState(rememberHaptic(settings.haptics))
    val cfg by rememberUpdatedState(settings)
    var dragging by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(
                Modifier
                    .weight(1f)
                    .fillMaxHeight()
                    .background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(20.dp))
                    .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(20.dp))
                    .pointerInput(Unit) {
                        val slop = viewConfiguration.touchSlop
                        val longPress = viewConfiguration.longPressTimeoutMillis
                        awaitEachGesture {
                            val down = awaitFirstDown(requireUnconsumed = false)
                            val start = down.uptimeMillis
                            var maxPointers = 1
                            var moved = false
                            var travel = Offset.Zero
                            var holding = false
                            var lastTime = start
                            while (true) {
                                val canLongPress = !moved && !holding && maxPointers == 1
                                val event = if (canLongPress) {
                                    val left = longPress - (lastTime - start)
                                    if (left <= 0) null else withTimeoutOrNull(left) { awaitPointerEvent() }
                                } else {
                                    awaitPointerEvent()
                                }
                                if (event == null) {
                                    // Segurou parado: começa a arrastar com o botão esquerdo pressionado.
                                    holding = true
                                    dragging = true
                                    haptic(true)
                                    ctl.buttonDown(Button.LEFT)
                                    continue
                                }
                                val pressed = event.changes.filter { it.pressed }
                                if (pressed.isEmpty()) break
                                maxPointers = maxOf(maxPointers, pressed.size)
                                val now = pressed.maxOf { it.uptimeMillis }
                                val dt = (now - lastTime).coerceAtLeast(1)
                                lastTime = now
                                if (pressed.size == 1 && maxPointers == 1) {
                                    val d = pressed[0].positionChange()
                                    travel += d
                                    if (!moved && travel.getDistance() > slop) moved = true
                                    if (moved || holding) {
                                        val g = InputMath.pointerGain(d.x, d.y, dt, cfg.sensitivity, cfg.acceleration)
                                        ctl.moveBy(d.x * g, d.y * g)
                                    }
                                } else if (pressed.size >= 2) {
                                    val d = pressed.fold(Offset.Zero) { acc, c -> acc + c.positionChange() } / pressed.size.toFloat()
                                    travel += d
                                    if (!moved && travel.getDistance() > slop) moved = true
                                    if (moved) {
                                        ctl.scrollBy(
                                            InputMath.scrollUnits(d.y, cfg.scrollSpeed, cfg.invertScroll),
                                            -InputMath.scrollUnits(d.x, cfg.scrollSpeed, cfg.invertScroll),
                                        )
                                    }
                                }
                                event.changes.forEach { it.consume() }
                            }
                            when {
                                holding -> {
                                    ctl.buttonUp(Button.LEFT)
                                    dragging = false
                                }
                                !moved && maxPointers >= 2 -> { haptic(false); ctl.click(Button.RIGHT) }
                                !moved -> { haptic(false); ctl.click(Button.LEFT) }
                            }
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    if (dragging) "Arrastando… solte o dedo para soltar" else
                        "Arraste para mover · Toque para clicar\nDois dedos: rolar ou clique direito\nToque e segure para arrastar",
                    textAlign = TextAlign.Center,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f),
                    modifier = Modifier.padding(24.dp),
                )
            }
            // Faixa de rolagem vertical (alternativa aos dois dedos).
            Box(
                Modifier
                    .width(44.dp)
                    .fillMaxHeight()
                    .background(MaterialTheme.colorScheme.secondaryContainer, RoundedCornerShape(20.dp))
                    .pointerInput(Unit) {
                        detectVerticalDragGestures { change, dy ->
                            change.consume()
                            ctl.scrollBy(InputMath.scrollUnits(dy, cfg.scrollSpeed, cfg.invertScroll), 0f)
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                Text("⇕", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSecondaryContainer)
            }
        }
        Row(Modifier.fillMaxWidth().height(64.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilledTonalButton(onClick = { haptic(false); ctl.click(Button.LEFT) }, modifier = Modifier.weight(1f).fillMaxHeight(), shape = RoundedCornerShape(16.dp)) { Text("Esquerdo") }
            FilledTonalButton(onClick = { haptic(false); ctl.doubleClick(Button.LEFT) }, modifier = Modifier.weight(0.8f).fillMaxHeight(), shape = RoundedCornerShape(16.dp)) { Text("Duplo") }
            FilledTonalButton(onClick = { haptic(false); ctl.click(Button.MIDDLE) }, modifier = Modifier.weight(0.6f).fillMaxHeight(), shape = RoundedCornerShape(16.dp)) { Text("Meio") }
            FilledTonalButton(onClick = { haptic(false); ctl.click(Button.RIGHT) }, modifier = Modifier.weight(1f).fillMaxHeight(), shape = RoundedCornerShape(16.dp)) { Text("Direito") }
        }
    }
}
