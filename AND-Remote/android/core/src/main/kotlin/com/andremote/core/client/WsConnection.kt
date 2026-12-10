package com.andremote.core.client

import com.andremote.core.protocol.Incoming
import com.andremote.core.protocol.Protocol
import com.andremote.core.security.FingerprintTrustManager
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.withTimeout
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.io.IOException
import java.util.concurrent.TimeUnit

class ConnectionClosed(message: String) : IOException(message)

/** Um WebSocket TLS para o computador, com fila de mensagens recebidas. */
class WsConnection private constructor(private val trust: FingerprintTrustManager) {
    private val inbox = Channel<Incoming>(Channel.UNLIMITED)
    private val opened = CompletableDeferred<Unit>()
    private lateinit var ws: WebSocket

    @Volatile var lastReceivedAt: Long = System.currentTimeMillis()
        private set

    val serverFingerprint: ByteArray? get() = trust.seenFingerprint

    private val listener = object : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
            opened.complete(Unit)
        }

        override fun onMessage(webSocket: WebSocket, text: String) {
            lastReceivedAt = System.currentTimeMillis()
            val msg = Incoming.parse(text)
            if (msg == null) {
                webSocket.close(1002, "invalid")
                return
            }
            inbox.trySend(msg)
        }

        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
            webSocket.close(1000, null)
            inbox.close(ConnectionClosed("Conexão encerrada pelo computador."))
        }

        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
            inbox.close(ConnectionClosed("Conexão encerrada."))
        }

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            val e = ConnectionClosed(describe(t))
            opened.completeExceptionally(e)
            inbox.close(e)
        }
    }

    suspend fun receive(timeoutMs: Long): Incoming = withTimeout(timeoutMs) {
        val r = inbox.receiveCatching()
        r.getOrNull() ?: throw (r.exceptionOrNull() ?: ConnectionClosed("Conexão encerrada."))
    }

    fun send(text: String): Boolean = ws.send(text)

    fun close() {
        ws.close(1000, null)
        inbox.close(ConnectionClosed("Conexão encerrada."))
    }

    fun cancel() {
        ws.cancel()
        inbox.close(ConnectionClosed("Conexão cancelada."))
    }

    companion object {
        /** Abre a conexão. [expectedFingerprint] nulo somente durante o pareamento. */
        suspend fun open(base: OkHttpClient, endpoint: Endpoint, expectedFingerprint: ByteArray?): WsConnection {
            val trust = FingerprintTrustManager(expectedFingerprint)
            val client = base.newBuilder()
                .sslSocketFactory(trust.sslContext().socketFactory, trust)
                // A identidade do computador é verificada pela impressão digital fixada (ou pelo código no pareamento),
                // não por nome de host: o certificado é autoassinado e o endereço é um IP da rede local.
                .hostnameVerifier { _, _ -> true }
                .connectTimeout(6, TimeUnit.SECONDS)
                .readTimeout(0, TimeUnit.SECONDS)
                .pingInterval(0, TimeUnit.SECONDS)
                .build()
            val host = if (endpoint.host.contains(':') && !endpoint.host.startsWith("[")) "[${endpoint.host}]" else endpoint.host
            val conn = WsConnection(trust)
            conn.ws = client.newWebSocket(Request.Builder().url("https://$host:${endpoint.port}${Protocol.PATH}").build(), conn.listener)
            try {
                withTimeout(10_000) { conn.opened.await() }
            } catch (e: Exception) {
                conn.cancel()
                throw if (e is ConnectionClosed) e else ConnectionClosed("O computador não respondeu.")
            }
            return conn
        }

        private fun describe(t: Throwable): String = when {
            t is javax.net.ssl.SSLHandshakeException || t.cause is java.security.cert.CertificateException ->
                "O certificado do computador mudou. Se você reinstalou o AND Remote no PC, remova o pareamento e pareie de novo."
            t is java.net.ConnectException -> "Não foi possível conectar. Verifique se o AND Remote está aberto no computador e se os dois estão no mesmo Wi-Fi."
            t is java.net.SocketTimeoutException -> "O computador não respondeu a tempo."
            t is java.net.UnknownHostException -> "Endereço não encontrado."
            else -> "Conexão perdida."
        }
    }
}
