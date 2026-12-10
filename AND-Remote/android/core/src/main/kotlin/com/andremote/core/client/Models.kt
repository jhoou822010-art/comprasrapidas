package com.andremote.core.client

/** Endereço de rede de um computador (descoberto por mDNS ou digitado). */
data class Endpoint(val host: String, val port: Int, val name: String? = null, val serverId: String? = null)

/** Computador pareado: a impressão digital do certificado e a chave do dispositivo nunca saem do celular. */
class PairedServer(
    val serverId: String,
    val name: String,
    val host: String,
    val port: Int,
    val fingerprint: ByteArray,
    val deviceKey: ByteArray,
    val pairedAt: Long,
) {
    fun withHost(host: String, port: Int) = PairedServer(serverId, name, host, port, fingerprint, deviceKey, pairedAt)
}

/** Identidade deste celular, criada uma vez por instalação. */
data class DeviceIdentity(val deviceId: String, val deviceName: String)

/** Armazenamento dos computadores pareados (no app: SharedPreferences + Android Keystore). */
interface ServerStore {
    fun all(): List<PairedServer>
    fun find(serverId: String): PairedServer? = all().firstOrNull { it.serverId == serverId }
    fun save(server: PairedServer)
    fun remove(serverId: String)
}

class InMemoryServerStore : ServerStore {
    private val map = LinkedHashMap<String, PairedServer>()
    @Synchronized override fun all() = map.values.toList()
    @Synchronized override fun save(server: PairedServer) { map[server.serverId] = server }
    @Synchronized override fun remove(serverId: String) { map.remove(serverId) }
}

/** Estado da conexão exibido pela interface. */
sealed interface ConnState {
    data object Idle : ConnState
    data class Connecting(val label: String) : ConnState
    /** Pareamento: o usuário deve digitar o código mostrado no computador. */
    data class AwaitingCode(val serverName: String, val attemptsLeft: Int, val error: String?) : ConnState
    /** Código conferido; esperando o clique em "Permitir" no computador. */
    data class AwaitingApproval(val serverName: String) : ConnState
    data class Connected(val server: PairedServer) : ConnState
    data class Reconnecting(val server: PairedServer, val attempt: Int, val inMs: Long) : ConnState
    data class Failed(val message: String, val server: PairedServer? = null) : ConnState
}
