package com.andremote.app.ui.screens

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import com.andremote.app.data.AppSettings
import com.andremote.app.ui.MainViewModel
import com.andremote.core.client.InputMath

/** Espaço inicial invisível: permite perceber o Backspace mesmo com o campo "vazio". */
private const val SENTINEL = " "

/**
 * Teclado: o que é digitado no teclado do celular vai ao computador na hora (acentos, ç e emojis inclusive).
 * Ctrl/Alt/Shift/Win funcionam como teclas "presas": ative, toque a tecla ou letra, e elas se soltam.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun KeyboardScreen(vm: MainViewModel, settings: AppSettings) {
    val ctl = vm.controller
    val haptic = rememberHaptic(settings.haptics)
    val mods = remember { mutableStateListOf<String>() }
    var field by remember { mutableStateOf(TextFieldValue(SENTINEL, TextRange(SENTINEL.length))) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }

    fun sendKey(name: String) {
        haptic(false)
        ctl.key(name, mods.toList())
        mods.clear()
    }

    fun onEdit(nv: TextFieldValue) {
        val old = field.text
        val new = nv.text
        if (mods.isNotEmpty()) {
            // Com modificador ativo, a próxima letra/número vira atalho (ex.: Ctrl + S) e não entra no campo.
            val d = InputMath.diff(old, new)
            val k = d.insert.singleOrNull()?.let(InputMath::shortcutKey)
            if (d.backspaces == 0 && k != null) {
                sendKey(k)
                return
            }
        }
        val d = InputMath.diff(old, new)
        repeat(d.backspaces.coerceAtMost(200)) { ctl.key("backspace") }
        if (d.insert.isNotEmpty()) ctl.typeText(d.insert)
        field = when {
            !new.startsWith(SENTINEL) -> TextFieldValue(SENTINEL + new, TextRange(SENTINEL.length + new.length)) // apagou o início
            new.length > 400 -> TextFieldValue(SENTINEL, TextRange(SENTINEL.length)) // evita campo enorme
            else -> nv
        }
    }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        OutlinedTextField(
            value = field,
            onValueChange = ::onEdit,
            label = { Text("Digite aqui — vai direto para o computador") },
            modifier = Modifier.fillMaxWidth().heightIn(min = 96.dp).focusRequester(focus),
            keyboardOptions = KeyboardOptions(
                capitalization = KeyboardCapitalization.Sentences,
                autoCorrectEnabled = false,
                keyboardType = KeyboardType.Text,
            ),
            maxLines = 4,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            TextButton(onClick = { field = TextFieldValue(SENTINEL, TextRange(SENTINEL.length)) }) { Text("Limpar campo (não apaga no PC)") }
        }

        Text("Modificadores", style = MaterialTheme.typography.titleSmall)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("ctrl" to "Ctrl", "alt" to "Alt", "shift" to "Shift", "win" to "Win").forEach { (k, label) ->
                FilterChip(selected = k in mods, onClick = { if (k in mods) mods.remove(k) else mods.add(k) }, label = { Text(label) })
            }
        }

        Text("Teclas", style = MaterialTheme.typography.titleSmall)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(
                "esc" to "Esc", "tab" to "Tab", "backspace" to "⌫ Apagar", "enter" to "↵ Enter", "delete" to "Del",
                "home" to "Home", "end" to "End", "pgup" to "PgUp", "pgdn" to "PgDn",
                "left" to "←", "up" to "↑", "down" to "↓", "right" to "→", "space" to "Espaço", "win" to "Iniciar ⊞",
            ).forEach { (k, label) -> FilledTonalButton(onClick = { sendKey(k) }) { Text(label) } }
        }

        Text("Atalhos", style = MaterialTheme.typography.titleSmall)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("c" to "Copiar", "v" to "Colar", "x" to "Recortar", "z" to "Desfazer", "a" to "Selecionar tudo").forEach { (k, label) ->
                OutlinedButton(onClick = { haptic(false); ctl.key(k, listOf("ctrl")) }) { Text("$label (Ctrl+${k.uppercase()})") }
            }
            OutlinedButton(onClick = { haptic(false); ctl.key("tab", listOf("alt")) }) { Text("Alternar janela (Alt+Tab)") }
        }

        Text("Teclas de função", style = MaterialTheme.typography.titleSmall)
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            (1..12).forEach { n -> OutlinedButton(onClick = { sendKey("f$n") }) { Text("F$n") } }
        }
    }
}
