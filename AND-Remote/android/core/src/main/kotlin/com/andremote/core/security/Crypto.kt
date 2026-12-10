package com.andremote.core.security

import java.math.BigInteger
import java.nio.ByteBuffer
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.util.Base64
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Primitivas do protocolo, idênticas às do servidor (windows/src/AndRemote.Core/Security/CryptoUtil.cs):
 * P-256 ECDH, SHA-256, HMAC-SHA256, HKDF (RFC 5869) e o código de verificação de 6 dígitos.
 */
object Crypto {
    private val random = SecureRandom()

    fun random(size: Int): ByteArray = ByteArray(size).also { random.nextBytes(it) }

    fun sha256(vararg parts: ByteArray): ByteArray {
        val md = MessageDigest.getInstance("SHA-256")
        parts.forEach { md.update(it) }
        return md.digest()
    }

    fun hmac(key: ByteArray, vararg parts: ByteArray): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(key, "HmacSHA256"))
        parts.forEach { mac.update(it) }
        return mac.doFinal()
    }

    fun hkdf(ikm: ByteArray, salt: ByteArray, info: ByteArray, length: Int = 32): ByteArray {
        val prk = hmac(if (salt.isEmpty()) ByteArray(32) else salt, ikm)
        val out = java.io.ByteArrayOutputStream()
        var t = ByteArray(0)
        var i = 1
        while (out.size() < length) {
            t = hmac(prk, t, info, byteArrayOf(i.toByte()))
            out.write(t)
            i++
        }
        return out.toByteArray().copyOf(length)
    }

    fun utf8(s: String): ByteArray = s.toByteArray(Charsets.UTF_8)

    /** Concatenação com prefixo de tamanho (4 bytes big-endian). */
    fun lp(vararg parts: ByteArray): ByteArray {
        val buf = ByteBuffer.allocate(parts.sumOf { 4 + it.size })
        parts.forEach { buf.putInt(it.size); buf.put(it) }
        return buf.array()
    }

    fun long(v: Long): ByteArray = ByteBuffer.allocate(8).putLong(v).array()

    fun constantTimeEquals(a: ByteArray?, b: ByteArray?): Boolean =
        a != null && b != null && MessageDigest.isEqual(a, b)

    fun b64(b: ByteArray): String = Base64.getEncoder().encodeToString(b)

    fun fromB64(s: String?, expectedLength: Int = -1): ByteArray? {
        if (s == null || s.length > 512) return null
        return try {
            Base64.getDecoder().decode(s).takeIf { expectedLength < 0 || it.size == expectedLength }
        } catch (e: IllegalArgumentException) {
            null
        }
    }

    fun hex(b: ByteArray): String = b.joinToString("") { "%02x".format(it) }

    fun fromHex(s: String): ByteArray? {
        if (s.length % 2 != 0) return null
        return try {
            ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
        } catch (e: NumberFormatException) {
            null
        }
    }

    // ---- ECDH P-256 ----

    fun newEcdhKeyPair(): KeyPair =
        KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1"), random) }.generateKeyPair()

    /** Chave pública não comprimida: 0x04 || X(32) || Y(32). */
    fun rawPublicKey(kp: KeyPair): ByteArray {
        val w = (kp.public as ECPublicKey).w
        return byteArrayOf(0x04) + fixed32(w.affineX) + fixed32(w.affineY)
    }

    private fun fixed32(v: BigInteger): ByteArray {
        val b = v.toByteArray()
        return when {
            b.size == 32 -> b
            b.size > 32 -> b.copyOfRange(b.size - 32, b.size)
            else -> ByteArray(32 - b.size) + b
        }
    }

    /** Segredo ECDH (coordenada X do ponto compartilhado). Rejeita pontos fora da curva. */
    fun ecdh(own: KeyPair, peerRaw: ByteArray): ByteArray {
        require(peerRaw.size == 65 && peerRaw[0] == 0x04.toByte()) { "Chave pública inválida" }
        val params = (own.public as ECPublicKey).params
        val x = BigInteger(1, peerRaw.copyOfRange(1, 33))
        val y = BigInteger(1, peerRaw.copyOfRange(33, 65))
        val p = (params.curve.field as java.security.spec.ECFieldFp).p
        val a = params.curve.a
        val b = params.curve.b
        require(x < p && y < p && y.modPow(BigInteger.TWO, p) == x.pow(3).add(a.multiply(x)).add(b).mod(p)) { "Ponto fora da curva" }
        val peer = KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(x, y), params))
        return KeyAgreement.getInstance("ECDH").run {
            init(own.private)
            doPhase(peer, true)
            generateSecret()
        }
    }

    // ---- Funções do protocolo ----

    fun commitment(pkS: ByteArray, nS: ByteArray): ByteArray = sha256(lp(utf8("ANDR-v1-commit"), pkS, nS))

    fun transcriptHash(fp: ByteArray, serverId: String, deviceId: String, pkC: ByteArray, pkS: ByteArray, nC: ByteArray, nS: ByteArray): ByteArray =
        sha256(lp(utf8("ANDR-v1-pair"), fp, utf8(serverId), utf8(deviceId), pkC, pkS, nC, nS))

    fun sas(transcriptHash: ByteArray): String {
        val h = hmac(transcriptHash, utf8("ANDR-v1-sas"))
        val n = (ByteBuffer.wrap(h, 0, 4).int.toLong() and 0xFFFFFFFFL) % 1_000_000L
        return "%06d".format(n)
    }

    fun confirmKey(z: ByteArray, th: ByteArray) = hkdf(z, th, utf8("ANDR-v1-confirm"))
    fun deviceKey(z: ByteArray, th: ByteArray) = hkdf(z, th, utf8("ANDR-v1-device-key"))

    fun authMac(key: ByteArray, fp: ByteArray, serverId: String, deviceId: String, nS: ByteArray, nC: ByteArray, ts: Long): ByteArray =
        hmac(key, lp(utf8("ANDR-v1-auth"), fp, utf8(serverId), utf8(deviceId), nS, nC, long(ts)))

    fun authOkMac(key: ByteArray, nS: ByteArray, nC: ByteArray): ByteArray =
        hmac(key, lp(utf8("ANDR-v1-auth-ok"), nS, nC))
}
