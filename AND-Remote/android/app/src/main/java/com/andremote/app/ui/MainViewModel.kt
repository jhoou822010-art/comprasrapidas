package com.andremote.app.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.andremote.app.AndRemoteApp
import com.andremote.app.data.AppSettings
import com.andremote.core.client.ConnState
import com.andremote.core.client.Endpoint
import com.andremote.core.client.PairedServer
import com.andremote.core.client.RemoteController
import com.andremote.core.protocol.Protocol
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

/** Liga a interface ao controlador de conexão e às configurações. */
class MainViewModel(app: Application) : AndroidViewModel(app) {
    private val graph = app as AndRemoteApp
    val controller: RemoteController = graph.controller
    val state: StateFlow<ConnState> = controller.state
    val notices: SharedFlow<String> = controller.notices
    val settings: StateFlow<AppSettings> = graph.settings.settings
    val servers: StateFlow<List<PairedServer>> = graph.servers.servers
    val discovered = graph.discovery.found
    val scanning = graph.discovery.scanning
    val discoveryError = graph.discovery.error
    val wifi = graph.wifi.wifi

    private var autoConnectTried = false

    init {
        viewModelScope.launch {
            controller.state.collect { s ->
                if (s is ConnState.Connected && settings.value.lastServerId != s.server.serverId) {
                    graph.settings.update { it.copy(lastServerId = s.server.serverId) }
                }
            }
        }
    }

    /** Ao abrir o app: conecta sozinho ao último computador usado, se o usuário quiser. */
    fun autoConnectOnce() {
        if (autoConnectTried) return
        autoConnectTried = true
        val st = settings.value
        if (!st.connectOnStart || state.value !is ConnState.Idle) return
        val last = st.lastServerId?.let { id -> servers.value.firstOrNull { it.serverId == id } } ?: return
        controller.connect(last)
    }

    fun startDiscovery() = graph.discovery.start()
    fun stopDiscovery() = graph.discovery.stop()
    fun rescan() = graph.discovery.restart()

    fun pair(endpoint: Endpoint) = controller.pair(endpoint)
    fun connect(server: PairedServer) = controller.connect(server)
    fun connectManual(host: String, port: Int) = controller.pair(Endpoint(host.trim(), port))
    fun submitCode(code: String) = controller.submitCode(code)
    fun cancel() = controller.cancelPairing()
    fun disconnect() = controller.disconnect()

    fun forget(serverId: String) {
        controller.forget(serverId)
        if (settings.value.lastServerId == serverId) graph.settings.update { it.copy(lastServerId = null) }
    }

    fun updateSettings(transform: (AppSettings) -> AppSettings) = graph.settings.update(transform)

    companion object {
        const val DEFAULT_PORT = Protocol.DEFAULT_PORT
    }
}
