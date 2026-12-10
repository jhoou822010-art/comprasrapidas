package com.andremote.app.ui.screens

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.andremote.app.R
import com.andremote.app.ui.theme.BrandGradient

@Composable
fun Logo(size: Dp = 72.dp) {
    Box(Modifier.size(size).clip(RoundedCornerShape(size * 0.22f)).background(BrandGradient)) {
        Image(painterResource(R.drawable.ic_launcher_foreground), contentDescription = "AND Remote", modifier = Modifier.size(size))
    }
}

/** Vibração curta opcional (sem permissão extra: usa o retorno háptico do sistema). */
@Composable
fun rememberHaptic(enabled: Boolean): (strong: Boolean) -> Unit {
    val h = LocalHapticFeedback.current
    return { strong ->
        if (enabled) h.performHapticFeedback(if (strong) HapticFeedbackType.LongPress else HapticFeedbackType.TextHandleMove)
    }
}
