package com.andremote.core

import com.andremote.core.client.InputMath
import com.andremote.core.security.Crypto
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class CryptoVectorTest {
    @Test
    fun hkdf_matches_rfc5869_case_1() {
        val okm = Crypto.hkdf(
            Crypto.fromHex("0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b")!!,
            Crypto.fromHex("000102030405060708090a0b0c")!!,
            Crypto.fromHex("f0f1f2f3f4f5f6f7f8f9")!!, 42,
        )
        assertEquals("3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865", Crypto.hex(okm))
    }

    /** Mesmo vetor de tests/AndRemote.Core.Tests (C#) e conferido em Python: Kotlin e C# calculam igual. */
    @Test
    fun shared_vector_with_windows_server() {
        val fp = ByteArray(32) { it.toByte() }
        val pk = ByteArray(65) { (it * 3).toByte() }
        val n = ByteArray(32) { (255 - it).toByte() }
        val th = Crypto.transcriptHash(fp, "sid-1", "did-1", pk, pk, n, n)
        assertEquals("00504ccc0d99dcbb78d8d801ab492d9161db4f5aea8c0970e3612c8189bc90a6", Crypto.hex(th))
        assertEquals("926343", Crypto.sas(th))
        val key = Crypto.hkdf(th, n, Crypto.utf8("ANDR-v1-device-key"))
        assertEquals("c5c0ff7771e815471a0bdd84c6113603c256976cd6c34514ba2437d1203e7d46",
            Crypto.hex(Crypto.authMac(key, fp, "sid-1", "did-1", n, fp, 1_700_000_000_000)))
    }

    @Test
    fun ecdh_agrees_and_rejects_invalid_points() {
        val a = Crypto.newEcdhKeyPair()
        val b = Crypto.newEcdhKeyPair()
        assertArrayEquals(Crypto.ecdh(a, Crypto.rawPublicKey(b)), Crypto.ecdh(b, Crypto.rawPublicKey(a)))
        val bogus = ByteArray(65).also { it[0] = 4; it[64] = 1 }
        assertThrows(IllegalArgumentException::class.java) { Crypto.ecdh(a, bogus) }
    }

    @Test
    fun different_certificate_changes_the_code() {
        val z = ByteArray(32)
        val th1 = Crypto.transcriptHash(Crypto.sha256(Crypto.utf8("real")), "s", "d", z, z, z, z)
        val th2 = Crypto.transcriptHash(Crypto.sha256(Crypto.utf8("mitm")), "s", "d", z, z, z, z)
        assertNotEquals(Crypto.sas(th1), Crypto.sas(th2))
    }
}

class InputMathTest {
    @Test
    fun text_diff_handles_typing_deleting_and_autocorrect() {
        assertEquals(InputMath.Diff(0, "a"), InputMath.diff("", "a"))
        assertEquals(InputMath.Diff(1, ""), InputMath.diff("ab", "a"))
        assertEquals(InputMath.Diff(3, "ção "), InputMath.diff("acao", "ação "))  // autocorreção troca o fim da palavra
        assertEquals(InputMath.Diff(1, ""), InputMath.diff("oi 😀", "oi "))       // emoji = 1 backspace
        assertEquals(InputMath.Diff(0, "é"), InputMath.diff("caf", "café"))
    }

    @Test
    fun acceleration_increases_gain_only_for_fast_moves() {
        val slow = InputMath.pointerGain(1f, 0f, 16, 1f, true)
        val fast = InputMath.pointerGain(40f, 0f, 16, 1f, true)
        assertEquals(InputMath.pointerGain(1f, 0f, 16, 1f, false), slow, 0.001f)
        assert(fast > slow * 2)
    }

    @Test
    fun shortcut_keys() {
        assertEquals("c", InputMath.shortcutKey('C'))
        assertEquals("5", InputMath.shortcutKey('5'))
        assertEquals(null, InputMath.shortcutKey('ç'))
    }
}
