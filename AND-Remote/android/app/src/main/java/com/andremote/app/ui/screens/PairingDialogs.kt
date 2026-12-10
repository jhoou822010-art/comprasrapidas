package com.andremote.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.DialogProperties
import com.andremote.app.ui.MainViewModel
import com.andremote.core.client.ConnState

/** Diálogos do pareamento: digitar o código do computador e aguardar a autorização lá. */
@Composable
fun PairingDialogs(vm: MainViewModel, state: ConnState) {
    when (state) {
        is ConnState.AwaitingCode -> CodeDialog(vm, state)
        is ConnState.AwaitingApproval -> AlertDialog(
            onDismissRequest = {},
            properties = DialogProperties(dismissOnClickOutside = false),
            title = { Text("Quase pronto") },
            text = {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(Modifier.size(28.dp))
                    Spacer(Modifier.width(16.dp))
                    Text("Código conferido. Agora clique em \"Permitir\" na janela do AND Remote no computador \"${state.serverName}\".")
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = vm::cancel) { Text("Cancelar") } },
        )
        else -> Unit
    }
}

@Composable
private fun CodeDialog(vm: MainViewModel, state: ConnState.AwaitingCode) {
    var code by remember(state.attemptsLeft) { mutableStateOf("") }
    val focus = remember { FocusRequester() }
    LaunchedEffect(state.attemptsLeft) { focus.requestFocus() }
    val submit = { if (code.length == 6) vm.submitCode(code) }
    AlertDialog(
        onDismissRequest = {},
        properties = DialogProperties(dismissOnClickOutside = false),
        title = { Text("Parear com ${state.serverName}") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Digite o código de 6 números que apareceu na tela do computador.")
                OutlinedTextField(
                    value = code,
                    onValueChange = { code = it.filter(Char::isDigit).take(6) },
                    singleLine = true,
                    isError = state.error != null,
                    textStyle = TextStyle(fontSize = 28.sp, fontFamily = FontFamily.Monospace, textAlign = TextAlign.Center, letterSpacing = 6.sp),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
                    keyboardActions = KeyboardActions(onDone = { submit() }),
                    modifier = Modifier.focusRequester(focus),
                )
                state.error?.let {
                    Text("$it (${state.attemptsLeft} tentativa(s) restante(s))", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }
                Text(
                    "O código confirma que você está falando com o seu computador e não com outro aparelho na rede.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        },
        confirmButton = { TextButton(onClick = submit, enabled = code.length == 6) { Text("Confirmar") } },
        dismissButton = { TextButton(onClick = vm::cancel) { Text("Cancelar") } },
    )
}
