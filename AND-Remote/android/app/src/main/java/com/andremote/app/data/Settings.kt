package com.andremote.app.data

import androidx.core.content.edit
import android.content.Context
import android.os.Build
import com.andremote.core.client.DeviceIdentity
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import java.util.UUID

enum class ThemeMode { SYSTEM, LIGHT, DARK }

data class AppSettings(
    val sensitivity: Float = 1.0f,
    val acceleration: Boolean = true,
    val scrollSpeed: Float = 1.0f,
    val invertScroll: Boolean = false,
    val haptics: Boolean = true,
    val theme: ThemeMode = ThemeMode.SYSTEM,
    val autoReconnect: Boolean = true,
    val connectOnStart: Boolean = true,
    val keepScreenOn: Boolean = true,
    val volumeKeysForSlides: Boolean = false,
    val lastServerId: String? = null,
)

class SettingsRepository(context: Context) {
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)
    private val _settings = MutableStateFlow(load())
    val settings: StateFlow<AppSettings> = _settings

    /** Identidade deste celular: um ID aleatório por instalação (não usa IMEI nem dados pessoais). */
    val identity: DeviceIdentity = DeviceIdentity(
        prefs.getString("device_id", null) ?: UUID.randomUUID().toString().also { prefs.edit { putString("device_id", it) } },
        listOfNotNull(Build.MANUFACTURER?.replaceFirstChar { it.uppercase() }, Build.MODEL).distinct().joinToString(" ").ifBlank { "Android" },
    )

    private fun load() = AppSettings(
        sensitivity = prefs.getFloat("sensitivity", 1.0f),
        acceleration = prefs.getBoolean("acceleration", true),
        scrollSpeed = prefs.getFloat("scroll_speed", 1.0f),
        invertScroll = prefs.getBoolean("invert_scroll", false),
        haptics = prefs.getBoolean("haptics", true),
        theme = runCatching { ThemeMode.valueOf(prefs.getString("theme", "SYSTEM")!!) }.getOrDefault(ThemeMode.SYSTEM),
        autoReconnect = prefs.getBoolean("auto_reconnect", true),
        connectOnStart = prefs.getBoolean("connect_on_start", true),
        keepScreenOn = prefs.getBoolean("keep_screen_on", true),
        volumeKeysForSlides = prefs.getBoolean("volume_keys_slides", false),
        lastServerId = prefs.getString("last_server", null),
    )

    fun update(transform: (AppSettings) -> AppSettings) {
        val s = transform(_settings.value)
        prefs.edit {
            putFloat("sensitivity", s.sensitivity)
            putBoolean("acceleration", s.acceleration)
            putFloat("scroll_speed", s.scrollSpeed)
            putBoolean("invert_scroll", s.invertScroll)
            putBoolean("haptics", s.haptics)
            putString("theme", s.theme.name)
            putBoolean("auto_reconnect", s.autoReconnect)
            putBoolean("connect_on_start", s.connectOnStart)
            putBoolean("keep_screen_on", s.keepScreenOn)
            putBoolean("volume_keys_slides", s.volumeKeysForSlides)
            putString("last_server", s.lastServerId)
        }
        _settings.value = s
    }
}
