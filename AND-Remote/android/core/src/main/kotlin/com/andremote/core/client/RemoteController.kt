package com.andremote.core.client

import com.andremote.core.protocol.Errors
import com.andremote.core.protocol.Out
import com.andremote.core.protocol.Protocol
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.selects.select
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import okhttp3.OkHttpClient
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Ponto central do app: pareia, conecta, reconecta e envia comandos ao computador.
 *
 * - Comandos só são enviados com a sessão autenticada; desconectado, são descartados (nada acumula para depois).
 * - Movimentos são somados e enviados no máximo a cada [moveIntervalMs], guardando a fração de pixel.
 * - Reconexão automática com espera crescente, exceto quando o usuário ou o computador encerrou de propósito.
 */
class RemoteController(
    private val scope: CoroutineScope,
    private val identity: DeviceIdentity,
    private val store: ServerStore,
    @Volatile var http: OkHttpClient = OkHttpClient(),
    /** Endereço mais recente de um computador pareado (descoberta mDNS); nulo usa o último conhecido. */
    var resolveEndpoint: (PairedServer) -> Endpoint? = { null },
    var autoReconnect: Boolean = true,
    private val moveIntervalMs: Long = 8,
) {
    private val _state = MutableStateFlow<ConnState>(ConnState.Idle)
    val state: StateFlow<ConnState> = _state.asStateFlow()

    private val _notices = MutableSharedFlow<String>(extraBufferCapacity = 8)
    /** Avisos curtos para a interface (ex.: entrada bloqueada pelo Windows). */
    val notices: SharedFlow<String> = _notices.asSharedFlow()

    private var job: Job? = null
    private var codeInput: CompletableDeferred<String>? = null

    private val sendLock = Any()
    @Volatile private var active: WsConnection? = null
    private var seq = 0L

    // Movimento acumulado (frações de pixel preservadas).
    private val moveLock = Any()
    private var accX = 0f
    private var accY = 0f
    private val moveSignal = Channel<Unit>(Channel.CONFLATED)
    private var scrollAccV = 0f
    private var scrollAccH = 0f

    init {
        scope.launch {
            for (s in moveSignal) {
                flushMove()
                delay(moveIntervalMs)
            }
        }
    }

    val isConnected: Boolean get() = active != null

    // ------------------------------------------------------------------ Conexão

    /**
     * Pareia com um computador (ou, se ele já estiver pareado, apenas conecta). A interface acompanha por [state]
     * e envia o código digitado com [submitCode].
     */
    fun pair(endpoint: Endpoint) = start {
        _state.value = ConnState.Connecting(endpoint.name ?: endpoint.host)
        val conn = WsConnection.open(http, endpoint, expectedFingerprint = null)
        try {
            val hello = Handshake.readHello(conn)
            // Já pareado com este computador: reconecta com o certificado fixado (nunca autentica sem pinagem).
            store.find(hello.serverId)?.let { known ->
                conn.cancel()
                val moved = known.withHost(endpoint.host, endpoint.port)
                store.save(moved)
                maintain(moved, null)
                return@start
            }
            val ch = Handshake.startPairing(conn, hello, identity)
            var attempts = 3
            var error: String? = null
            while (true) {
                _state.value = ConnState.AwaitingCode(hello.name, attempts, error)
                val input = CompletableDeferred<String>().also { codeInput = it }
                // Enquanto o usuário digita, vigia a conexão: o computador pode recusar ou o tempo acabar.
                val watcher = async { conn.receive(130_000) }
                val typed = try {
                    withTimeout(120_000) {
                        select<String> {
                            input.onAwait { it }
                            watcher.onAwait { m -> Handshake.expect(m, "pair_ok"); throw ProtocolException(null, "Resposta inesperada.") }
                        }
                    }
                } catch (e: TimeoutCancellationException) {
                    Handshake.abort(conn)
                    throw ProtocolException("pair_timeout", Errors.describe("pair_timeout", null))
                } finally {
                    watcher.cancel()
                }
                if (typed.filter { it.isDigit() } == ch.code) break
                if (--attempts == 0) {
                    Handshake.abort(conn)
                    throw ProtocolException("code_mismatch", "Código incorreto. Por segurança o pareamento foi cancelado; comece de novo.")
                }
                error = "Código incorreto. Confira os 6 números na tela do computador."
            }
            Handshake.sendConfirm(conn, ch)
            _state.value = ConnState.AwaitingApproval(hello.name)
            val server = Handshake.finishPairing(conn, hello, ch, endpoint)
            store.save(server)
            Handshake.authenticate(conn, hello, server, identity)
            val end = runSession(conn, server)
            conn.cancel()
            if (end is SessionEnd.Lost) maintain(server, end)
        } finally {
            conn.cancel()
        }
    }

    fun submitCode(code: String) {
        codeInput?.complete(code)
    }

    /** Conecta a um computador já pareado (com reconexão automática se ativada). */
    fun connect(server: PairedServer) = start { maintain(server, null) }

    /**
     * Mantém a sessão com um computador pareado: conecta, autentica e, se a conexão cair sem ter sido encerrada
     * de propósito, tenta de novo com espera crescente. [lost] indica que uma sessão acabou de cair.
     */
    private suspend fun CoroutineScope.maintain(server: PairedServer, lost: SessionEnd.Lost?) {
        var attempt = 0
        var current = server
        var outcome: SessionEnd? = lost
        while (isActive) {
            if (outcome is SessionEnd.Lost) {
                if (!autoReconnect || attempt >= MAX_RECONNECT) {
                    _state.value = ConnState.Failed(outcome.message, current)
                    return
                }
                val wait = BACKOFF_MS[minOf(attempt, BACKOFF_MS.size - 1)]
                attempt++
                _state.value = ConnState.Reconnecting(current, attempt, wait)
                delay(wait)
            } else if (outcome != null) {
                return
            }
            val endpoint = resolveEndpoint(current) ?: Endpoint(current.host, current.port)
            if (endpoint.host != current.host || endpoint.port != current.port) {
                current = current.withHost(endpoint.host, endpoint.port)
                store.save(current)
            }
            if (attempt == 0) _state.value = ConnState.Connecting(current.name)
            outcome = try {
                val conn = WsConnection.open(http, endpoint, current.fingerprint)
                try {
                    val hello = Handshake.readHello(conn)
                    Handshake.authenticate(conn, hello, current, identity)
                    attempt = 0
                    runSession(conn, current)
                } finally {
                    conn.cancel()
                }
            } catch (e: ConnectionClosed) {
                // Certificado diferente do pareado não se resolve tentando de novo.
                if (e.message?.contains("certificado") == true) {
                    _state.value = ConnState.Failed(e.message!!, current)
                    return
                }
                SessionEnd.Lost(e.message ?: "Conexão perdida.")
            } catch (e: TimeoutCancellationException) {
                SessionEnd.Lost("O computador não respondeu.")
            }
        }
    }

    /** Desconexão pedida pelo usuário: não reconecta. */
    fun disconnect() {
        job?.cancel()
        job = null
        active?.close()
        active = null
        _state.value = ConnState.Idle
    }

    /** Esquece um computador: pede ao PC para remover este celular (se conectado) e apaga a chave local. */
    fun forget(serverId: String) {
        val conn = active
        val st = _state.value
        if (conn != null && st is ConnState.Connected && st.server.serverId == serverId) {
            sendCommand("unpair")
        }
        store.remove(serverId)
        if (st is ConnState.Connected && st.server.serverId == serverId || st is ConnState.Reconnecting && st.server.serverId == serverId ||
            st is ConnState.Failed && st.server?.serverId == serverId) {
            disconnect()
        }
    }

    fun cancelPairing() {
        disconnect()
    }

    private fun start(block: suspend CoroutineScope.() -> Unit) {
        job?.cancel()
        active?.cancel()
        active = null
        codeInput = null
        job = scope.launch {
            try {
                block()
            } catch (e: CancellationException) {
                throw e
            } catch (e: ProtocolException) {
                _state.value = ConnState.Failed(e.message ?: "Erro.")
            } catch (e: ConnectionClosed) {
                _state.value = ConnState.Failed(e.message ?: "Conexão perdida.")
            } catch (e: TimeoutCancellationException) {
                _state.value = ConnState.Failed("O computador não respondeu.")
            } catch (e: Exception) {
                _state.value = ConnState.Failed("Erro inesperado: ${e.message}")
            } finally {
                active = null
            }
        }
    }

    private sealed interface SessionEnd {
        data class Lost(val message: String) : SessionEnd
        data object Ended : SessionEnd
    }

    /** Sessão autenticada: recebe mensagens, mantém o heartbeat e decide o que fazer quando terminar. */
    private suspend fun runSession(conn: WsConnection, server: PairedServer): SessionEnd {
        synchronized(sendLock) {
            seq = 0
            active = conn
        }
        synchronized(moveLock) { accX = 0f; accY = 0f; scrollAccV = 0f; scrollAccH = 0f }
        _state.value = ConnState.Connected(server)
        val heartbeat = scope.launch {
            while (isActive) {
                delay(Protocol.PING_INTERVAL_MS)
                if (System.currentTimeMillis() - conn.lastReceivedAt > Protocol.DEAD_AFTER_MS) {
                    conn.cancel()
                    break
                }
                sendCommand("ping")
            }
        }
        try {
            while (true) {
                val m = try {
                    conn.receive(Protocol.DEAD_AFTER_MS + 5_000)
                } catch (e: TimeoutCancellationException) {
                    return SessionEnd.Lost("O computador parou de responder.")
                } catch (e: ConnectionClosed) {
                    return SessionEnd.Lost(e.message ?: "Conexão perdida.")
                }
                when (m.type) {
                    "pong" -> Unit
                    "warn" -> _notices.tryEmit(m.str("msg") ?: "Aviso do computador.")
                    "bye" -> {
                        // "shutdown": o programa foi fechado/reiniciado no PC; vale tentar de novo. "user": não reconectar.
                        if (m.str("reason") == "shutdown") return SessionEnd.Lost(m.str("msg") ?: "O computador encerrou a conexão.")
                        _state.value = ConnState.Failed("Desconectado pelo computador.", server)
                        return SessionEnd.Ended
                    }
                    "revoked" -> {
                        store.remove(server.serverId)
                        _state.value = ConnState.Failed("Este celular foi removido no computador. Pareie de novo para voltar a usar.")
                        return SessionEnd.Ended
                    }
                    "err" -> {
                        val code = m.str("code")
                        if (code == "unknown_device") store.remove(server.serverId)
                        _state.value = ConnState.Failed(Errors.describe(code, m.str("msg")), if (code == "unknown_device") null else server)
                        return SessionEnd.Ended
                    }
                }
            }
        } finally {
            heartbeat.cancel()
            synchronized(sendLock) { if (active === conn) active = null }
        }
    }

    // ------------------------------------------------------------------ Comandos

    /** Envia um comando da sessão com número de sequência. Sem conexão, o comando é descartado. */
    private fun sendCommand(type: String, vararg fields: Pair<String, Any?>): Boolean = synchronized(sendLock) {
        val conn = active ?: return false
        seq++
        conn.send(Out.build(type, "s" to seq, *fields))
    }

    /** Desloca o cursor em pixels do computador (frações acumulam). */
    fun moveBy(dx: Float, dy: Float) {
        if (active == null) return
        synchronized(moveLock) {
            accX += dx
            accY += dy
        }
        moveSignal.trySend(Unit)
    }

    private fun flushMove() {
        val (ix, iy) = synchronized(moveLock) {
            val ix = accX.toInt().coerceIn(-Protocol.MAX_MOVE, Protocol.MAX_MOVE)
            val iy = accY.toInt().coerceIn(-Protocol.MAX_MOVE, Protocol.MAX_MOVE)
            accX -= ix
            accY -= iy
            ix to iy
        }
        if (ix != 0 || iy != 0) sendCommand("mv", "dx" to ix, "dy" to iy)
    }

    /** Rola: valores em unidades da roda do Windows (120 = um "clique"). Frações acumulam. */
    fun scrollBy(vertical: Float, horizontal: Float) {
        val (v, h) = synchronized(moveLock) {
            scrollAccV += vertical
            scrollAccH += horizontal
            val v = scrollAccV.roundToInt().takeIf { abs(it) >= 1 } ?: 0
            val h = scrollAccH.roundToInt().takeIf { abs(it) >= 1 } ?: 0
            scrollAccV -= v
            scrollAccH -= h
            v to h
        }
        if (v != 0 || h != 0) {
            flushMove()
            sendCommand("scr", "v" to v.coerceIn(-12000, 12000), "h" to h.coerceIn(-12000, 12000))
        }
    }

    enum class Button(val code: String) { LEFT("l"), RIGHT("r"), MIDDLE("m") }

    fun click(button: Button = Button.LEFT) = flushThen { sendCommand("btn", "b" to button.code, "a" to "click") }
    fun doubleClick(button: Button = Button.LEFT) = flushThen { sendCommand("btn", "b" to button.code, "a" to "dbl") }
    fun buttonDown(button: Button = Button.LEFT) = flushThen { sendCommand("btn", "b" to button.code, "a" to "down") }
    fun buttonUp(button: Button = Button.LEFT) = flushThen { sendCommand("btn", "b" to button.code, "a" to "up") }

    /** Texto livre (acentos e emojis preservados). Textos longos são divididos. */
    fun typeText(text: String): Boolean {
        if (text.isEmpty()) return false
        var ok = true
        var i = 0
        while (i < text.length) {
            var end = minOf(text.length, i + Protocol.MAX_TEXT)
            if (end < text.length && Character.isHighSurrogate(text[end - 1])) end--
            ok = sendCommand("txt", "text" to text.substring(i, end)) && ok
            i = end
        }
        return ok
    }

    fun key(name: String, modifiers: List<String> = emptyList()) = sendCommand("key", "k" to name, "m" to modifiers)
    fun media(action: String) = sendCommand("media", "a" to action)
    fun presentation(action: String) = sendCommand("pres", "a" to action)

    private inline fun flushThen(block: () -> Boolean): Boolean {
        flushMove()
        return block()
    }

    companion object {
        const val MAX_RECONNECT = 20 // cerca de 4 minutos tentando
        val BACKOFF_MS = longArrayOf(1_000, 2_000, 4_000, 8_000, 15_000)
    }
}
