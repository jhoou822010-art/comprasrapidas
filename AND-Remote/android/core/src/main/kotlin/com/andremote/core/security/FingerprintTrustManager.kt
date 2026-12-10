package com.andremote.core.security

import java.security.SecureRandom
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager

/**
 * Valida o certificado TLS do computador pela impressão digital SHA-256 gravada no pareamento (certificate pinning).
 * Sem impressão esperada (somente durante o pareamento), aceita o certificado e registra a impressão vista; essa
 * impressão entra no código de verificação, então um intermediário é detectado quando o usuário digita o código.
 */
class FingerprintTrustManager(private val expected: ByteArray?) : X509TrustManager {
    @Volatile
    var seenFingerprint: ByteArray? = null
        private set

    override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
        val leaf = chain?.firstOrNull() ?: throw CertificateException("Sem certificado")
        val fp = Crypto.sha256(leaf.encoded)
        seenFingerprint = fp
        if (expected != null && !Crypto.constantTimeEquals(fp, expected)) {
            throw CertificateException("Certificado do computador diferente do pareado")
        }
    }

    override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) =
        throw CertificateException("Não usado")

    override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()

    fun sslContext(): SSLContext = SSLContext.getInstance("TLS").apply { init(null, arrayOf(this@FingerprintTrustManager), SecureRandom()) }
}
