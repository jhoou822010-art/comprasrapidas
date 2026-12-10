package com.andremote.app

import android.app.Application
import android.net.Network
import com.andremote.app.data.AndroidServerStore
import com.andremote.app.data.SettingsRepository
import com.andremote.app.net.Discovery
import com.andremote.app.net.WifiMonitor
import com.andremote.core.client.ConnState
import com.andremote.core.client.Endpoint
import com.andremote.core.client.RemoteController
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient

/** Objetos que vivem enquanto o processo do app existir (a conexão sobrevive a rotações de tela). */
class AndRemoteApp : Application() {
    lateinit var settings: SettingsRepository
        private set
    lateinit var servers: AndroidServerStore
        private set
    lateinit var discovery: Discovery
        private set
    lateinit var controller: RemoteController
        private set
    lateinit var wifi: WifiMonitor
        private set

    val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val baseHttp = OkHttpClient()

    override fun onCreate() {
        super.onCreate()
        settings = SettingsRepository(this)
        servers = AndroidServerStore(this)
        discovery = Discovery(this)
        controller = RemoteController(appScope, settings.identity, servers, baseHttp)
        controller.resolveEndpoint = { s -> discovery.find(s.serverId)?.let { Endpoint(it.host, it.port, it.name, it.serverId) } }
        wifi = WifiMonitor(this, ::onWifiChanged)
        wifi.start()
        appScope.launch { settings.settings.collectLatest { controller.autoReconnect = it.autoReconnect } }
    }

    private fun onWifiChanged(network: Network?) {
        controller.http = if (network != null) baseHttp.newBuilder().socketFactory(network.socketFactory).build() else baseHttp
        // Wi-Fi voltou: reconecta já, sem esperar o próximo intervalo.
        val st = controller.state.value
        if (network != null && settings.settings.value.autoReconnect) {
            when (st) {
                is ConnState.Reconnecting -> controller.connect(st.server)
                else -> Unit
            }
        }
        if (network != null) discovery.restart()
    }
}
