package com.andremote.app.net

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.os.Handler
import android.os.Looper
import com.andremote.core.client.Endpoint
import com.andremote.core.protocol.Protocol
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import java.net.Inet4Address

/** Computador anunciado na rede local. */
data class DiscoveredPc(val serverId: String, val name: String, val host: String, val port: Int) {
    fun endpoint() = Endpoint(host, port, name, serverId)
}

/**
 * Descoberta automática via mDNS/DNS-SD (serviço "_andremote._tcp") usando o NsdManager do Android.
 * As resoluções são feitas uma por vez (limitação do NsdManager em versões antigas).
 */
class Discovery(context: Context) {
    private val nsd = context.getSystemService(Context.NSD_SERVICE) as NsdManager
    private val wifi = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
    private val main = Handler(Looper.getMainLooper())
    private var lock: WifiManager.MulticastLock? = null
    private var listener: NsdManager.DiscoveryListener? = null
    private val pending = ArrayDeque<NsdServiceInfo>()
    private var resolving = false
    private val byName = LinkedHashMap<String, DiscoveredPc>()

    private val _found = MutableStateFlow<List<DiscoveredPc>>(emptyList())
    val found: StateFlow<List<DiscoveredPc>> = _found

    private val _scanning = MutableStateFlow(false)
    val scanning: StateFlow<Boolean> = _scanning

    private val _error = MutableStateFlow<String?>(null)
    val error: StateFlow<String?> = _error

    fun find(serverId: String): DiscoveredPc? = _found.value.firstOrNull { it.serverId == serverId }

    fun start() = main.post {
        if (listener != null) return@post
        _error.value = null
        lock = wifi.createMulticastLock("andremote").apply { setReferenceCounted(false); acquire() }
        val l = object : NsdManager.DiscoveryListener {
            override fun onDiscoveryStarted(serviceType: String) { _scanning.value = true }
            override fun onDiscoveryStopped(serviceType: String) { _scanning.value = false }
            override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
                main.post {
                    _scanning.value = false
                    _error.value = "A busca automática falhou (código $errorCode). Use \"Conectar por IP\"."
                    listener = null
                    releaseLock()
                }
            }
            override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) = Unit
            override fun onServiceFound(info: NsdServiceInfo) = main.post { enqueue(info) }.let { }
            override fun onServiceLost(info: NsdServiceInfo) = main.post {
                byName.remove(info.serviceName)
                publish()
            }.let { }
        }
        listener = l
        nsd.discoverServices(Protocol.SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, l)
    }

    fun stop() = main.post {
        listener?.let { runCatching { nsd.stopServiceDiscovery(it) } }
        listener = null
        _scanning.value = false
        pending.clear()
        releaseLock()
    }

    fun restart() {
        stop()
        main.post {
            byName.clear()
            publish()
        }
        start()
    }

    private fun releaseLock() {
        lock?.let { if (it.isHeld) it.release() }
        lock = null
    }

    private fun enqueue(info: NsdServiceInfo) {
        pending.addLast(info)
        resolveNext()
    }

    @Suppress("DEPRECATION") // resolveService continua funcionando em todas as versões suportadas
    private fun resolveNext() {
        if (resolving) return
        val info = pending.removeFirstOrNull() ?: return
        resolving = true
        nsd.resolveService(info, object : NsdManager.ResolveListener {
            override fun onResolveFailed(serviceInfo: NsdServiceInfo, errorCode: Int) = main.post {
                resolving = false
                if (errorCode == NsdManager.FAILURE_ALREADY_ACTIVE) main.postDelayed({ enqueue(info) }, 300)
                resolveNext()
            }.let { }

            override fun onServiceResolved(serviceInfo: NsdServiceInfo) = main.post {
                resolving = false
                accept(serviceInfo)
                resolveNext()
            }.let { }
        })
    }

    @Suppress("DEPRECATION")
    private fun accept(info: NsdServiceInfo) {
        val attrs = info.attributes.mapValues { (_, v) -> v?.toString(Charsets.UTF_8) ?: "" }
        if (attrs["v"] != Protocol.VERSION.toString()) return
        val id = attrs["id"] ?: return
        val address = info.host ?: return
        // Prefere IPv4 (mais simples para o usuário conferir); IPv6 também funciona.
        val host = if (address is Inet4Address) address.hostAddress else address.hostAddress?.substringBefore('%')
        byName[info.serviceName] = DiscoveredPc(id, attrs["name"]?.ifBlank { null } ?: info.serviceName, host ?: return, info.port)
        publish()
    }

    private fun publish() {
        _found.value = byName.values.distinctBy { it.serverId }.sortedBy { it.name.lowercase() }
    }
}
