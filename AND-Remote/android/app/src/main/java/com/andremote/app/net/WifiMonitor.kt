package com.andremote.app.net

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * Acompanha a rede Wi-Fi. A conexão com o computador é feita pela rede Wi-Fi mesmo quando o Android prefere os
 * dados móveis (Wi-Fi sem internet), usando a fábrica de sockets dessa rede.
 */
class WifiMonitor(context: Context, private val onChange: (Network?) -> Unit) {
    private val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    private val _wifi = MutableStateFlow<Network?>(null)
    val wifi: StateFlow<Network?> = _wifi

    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            _wifi.value = network
            onChange(network)
        }

        override fun onLost(network: Network) {
            if (_wifi.value == network) {
                _wifi.value = null
                onChange(null)
            }
        }
    }

    fun start() {
        val req = NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build()
        cm.registerNetworkCallback(req, callback)
    }
}
