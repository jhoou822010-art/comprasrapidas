package com.andremote.core.client

import com.andremote.core.protocol.Errors
import com.andremote.core.protocol.Incoming
import com.andremote.core.protocol.Out
import com.andremote.core.protocol.Protocol
import com.andremote.core.security.Crypto

/** Erro do protocolo com o código enviado pelo servidor (ex.: "pair_rejected"). */
class ProtocolException(val code: String?, message: String) : Exception(message)

data class Hello(val serverId: String, val name: String, val nonce: ByteArray, val pairingOpen: Boolean)

/** Etapas do handshake (pareamento e autenticação). Espelham protocol/PROTOCOL.md. */
object Handshake {
    suspend fun readHello(conn: WsConnection): Hello {
        val m = conn.receive(8_000)
        if (m.type != "hello") throw ProtocolException(null, "Resposta inesperada do computador.")
        if (m.long("v")?.toInt() != Protocol.VERSION) throw ProtocolException("version", "Versões incompatíveis do AND Remote. Atualize o app e o programa do computador.")
        val sid = m.str("sid") ?: throw ProtocolException(null, "hello inválido")
        val nonce = Crypto.fromB64(m.str("n"), 32) ?: throw ProtocolException(null, "hello inválido")
        return Hello(sid, m.str("name") ?: "Computador", nonce, m.bool("pairing") == true)
    }

    fun expect(m: Incoming, type: String): Incoming {
        if (m.type == type) return m
        if (m.type == "err") throw ProtocolException(m.str("code"), Errors.describe(m.str("code"), m.str("msg")))
        throw ProtocolException(null, "Resposta inesperada: ${m.type}")
    }

    /** Resultado intermediário do pareamento: o código a conferir e o que é preciso para concluir. */
    class PairingChallenge internal constructor(
        val code: String,
        internal val confirmKey: ByteArray,
        internal val deviceKey: ByteArray,
        val fingerprint: ByteArray,
    )

    suspend fun startPairing(conn: WsConnection, hello: Hello, identity: DeviceIdentity): PairingChallenge {
        val fp = conn.serverFingerprint ?: throw ProtocolException(null, "Certificado não verificado.")
        val kp = Crypto.newEcdhKeyPair()
        val pkC = Crypto.rawPublicKey(kp)
        conn.send(Out.build("pair_init", "did" to identity.deviceId, "dn" to identity.deviceName.take(64), "pk" to Crypto.b64(pkC)))
        val commit = expect(conn.receive(10_000), "pair_commit")
        val pkS = Crypto.fromB64(commit.str("pk"), 65) ?: throw ProtocolException(null, "pair_commit inválido")
        val c = Crypto.fromB64(commit.str("c"), 32) ?: throw ProtocolException(null, "pair_commit inválido")
        val nC = Crypto.random(32)
        conn.send(Out.build("pair_nonce", "n" to Crypto.b64(nC)))
        val reveal = expect(conn.receive(10_000), "pair_reveal")
        val nS = Crypto.fromB64(reveal.str("n"), 32) ?: throw ProtocolException(null, "pair_reveal inválido")
        if (!Crypto.constantTimeEquals(Crypto.commitment(pkS, nS), c)) throw ProtocolException(null, "Compromisso do computador não confere.")
        val th = Crypto.transcriptHash(fp, hello.serverId, identity.deviceId, pkC, pkS, nC, nS)
        val z = Crypto.ecdh(kp, pkS)
        return PairingChallenge(Crypto.sas(th), Crypto.confirmKey(z, th), Crypto.deviceKey(z, th), fp)
    }

    fun sendConfirm(conn: WsConnection, ch: PairingChallenge) {
        conn.send(Out.build("pair_confirm", "m" to Crypto.b64(Crypto.hmac(ch.confirmKey, Crypto.utf8("client-confirm")))))
    }

    fun abort(conn: WsConnection) {
        conn.send(Out.build("pair_abort", "r" to "code_mismatch"))
        conn.close()
    }

    /** Espera a autorização no computador e verifica a confirmação do servidor. */
    suspend fun finishPairing(conn: WsConnection, hello: Hello, ch: PairingChallenge, endpoint: Endpoint): PairedServer {
        val ok = expect(conn.receive(135_000), "pair_ok")
        val mac = Crypto.fromB64(ok.str("m"), 32)
        if (!Crypto.constantTimeEquals(mac, Crypto.hmac(ch.confirmKey, Crypto.utf8("server-confirm"))))
            throw ProtocolException(null, "Confirmação do computador inválida.")
        return PairedServer(hello.serverId, hello.name, endpoint.host, endpoint.port, ch.fingerprint, ch.deviceKey, System.currentTimeMillis())
    }

    /** Autenticação mútua com a chave do dispositivo; usa o desafio do hello. */
    suspend fun authenticate(conn: WsConnection, hello: Hello, server: PairedServer, identity: DeviceIdentity) {
        if (hello.serverId != server.serverId) throw ProtocolException("wrong_server", "Outro computador respondeu neste endereço.")
        val nC = Crypto.random(32)
        val ts = System.currentTimeMillis()
        val mac = Crypto.authMac(server.deviceKey, server.fingerprint, server.serverId, identity.deviceId, hello.nonce, nC, ts)
        conn.send(Out.build("auth", "did" to identity.deviceId, "n" to Crypto.b64(nC), "ts" to ts, "m" to Crypto.b64(mac)))
        val ok = expect(conn.receive(10_000), "auth_ok")
        if (!Crypto.constantTimeEquals(Crypto.fromB64(ok.str("m"), 32), Crypto.authOkMac(server.deviceKey, hello.nonce, nC)))
            throw ProtocolException("auth_failed", "O computador não comprovou a identidade.")
    }
}
