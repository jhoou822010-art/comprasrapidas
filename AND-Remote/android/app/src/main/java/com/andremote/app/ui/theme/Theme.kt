package com.andremote.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import com.andremote.app.data.ThemeMode

val Indigo = Color(0xFF303F9F)
val Teal = Color(0xFF00A896)
val BrandGradient = Brush.verticalGradient(listOf(Indigo, Teal))

private val Light = lightColorScheme(
    primary = Indigo,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFDDE1FF),
    onPrimaryContainer = Color(0xFF001257),
    secondary = Teal,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFB7F2E6),
    onSecondaryContainer = Color(0xFF00201B),
    background = Color(0xFFF7F8FC),
    surface = Color(0xFFF7F8FC),
    surfaceVariant = Color(0xFFE3E5F0),
)

private val Dark = darkColorScheme(
    primary = Color(0xFFB9C3FF),
    onPrimary = Color(0xFF07237B),
    primaryContainer = Color(0xFF283B8F),
    onPrimaryContainer = Color(0xFFDDE1FF),
    secondary = Color(0xFF5ADBC6),
    onSecondary = Color(0xFF00382F),
    secondaryContainer = Color(0xFF005046),
    onSecondaryContainer = Color(0xFFB7F2E6),
    background = Color(0xFF101318),
    surface = Color(0xFF101318),
    surfaceVariant = Color(0xFF2A2E38),
)

@Composable
fun AndRemoteTheme(mode: ThemeMode, content: @Composable () -> Unit) {
    val dark = when (mode) {
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
    }
    MaterialTheme(colorScheme = if (dark) Dark else Light, typography = Typography(), content = content)
}
