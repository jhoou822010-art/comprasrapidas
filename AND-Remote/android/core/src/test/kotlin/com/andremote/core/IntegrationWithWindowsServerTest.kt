package com.andremote.core

import com.andremote.core.client.ConnState
import com.andremote.core.client.DeviceIdentity
import com.andremote.core.client.Endpoint
import com.andremote.core.client.InMemoryServerStore
import com.andremote.core.client.PairedServer
import com.andremote.core.client.RemoteController
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import java.io.File
import java.nio.file.Files
import java.util.UUID
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/**
 * Integração REAL entre o cliente Kotlin do app e o servidor C# do Windows (tests/AndRemote.TestHost):
 * TLS, pareamento com código, autenticação, comandos, desconexão, reconexão, revogação e pinagem.
 * O host usa um gravador no lugar do SendInput (o envio ao Windows é testado em AndRemote.Desktop.Tests).
 */
class IntegrationWithWindowsServerTest {
    private class Host(val dir: File) {
        val proc: Process
        val lines = LinkedBlockingQueue<String>()
        val port: Int

        init {
            val dll = System.getProperty("andremote.testhost")
            proc = ProcessBuilder("dotnet", dll, dir.absolutePath).redirectErrorStream(true).start()
            Thread {
                proc.inputStream.bufferedReader().forEachLine { lines.add(it) }
            }.apply { isDaemon = true }.start()
            val ready = expect("READY")
            port = ready.split(" ")[1].toInt()
        }

        fun cmd(s: String) {
            proc.outputStream.write((s + "\n").toByteArray())
            proc.outputStream.flush()
        }

        fun expect(prefix: String, timeoutMs: Long = 10_000): String {
            val end = System.currentTimeMillis() + timeoutMs
            while (true) {
                val left = end - System.currentTimeMillis()
                check(left > 0) { "Host não emitiu '$prefix'" }
                val l = lines.poll(left, TimeUnit.MILLISECONDS) ?: continue
                if (l.startsWith(prefix)) return l
            }
        }

        /** Junta os eventos INPUT até [until] ser satisfeito. */
        fun inputs(timeoutMs: Long = 5_000, until: (List<JsonObject>) -> Boolean): List<JsonObject> {
            val all = mutableListOf<JsonObject>()
            val end = System.currentTimeMillis() + timeoutMs
            while (!until(all)) {
                val left = end - System.currentTimeMillis()
                check(left > 0) { "Eventos esperados não chegaram: $all" }
                val l = lines.poll(left, TimeUnit.MILLISECONDS) ?: continue
                if (l.startsWith("INPUT ")) all += (Json.parseToJsonElement(l.removePrefix("INPUT ")) as JsonArray).map { it as JsonObject }
            }
            return all
        }

        /** Queda abrupta (processo morto), como perder o Wi-Fi ou desligar o PC. */
        fun kill() {
            proc.destroyForcibly()
            proc.waitFor(3, TimeUnit.SECONDS)
        }

        fun stop() {
            runCatching { cmd("quit") }
            if (!proc.waitFor(3, TimeUnit.SECONDS)) proc.destroyForcibly()
        }
    }

    private lateinit var dir: File
    private lateinit var host: Host
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val store = InMemoryServerStore()
    private val identity = DeviceIdentity(UUID.randomUUID().toString(), "Celular de Integração")
    private lateinit var ctl: RemoteController

    @Before
    fun setUp() {
        val dll = System.getProperty("andremote.testhost")
        assumeTrue("Compile tests/AndRemote.TestHost para rodar a integração", dll != null && File(dll).exists())
        dir = Files.createTempDirectory("andr-int").toFile()
        host = Host(dir)
        ctl = RemoteController(scope, identity, store)
    }

    @After
    fun tearDown() {
        if (::ctl.isInitialized) ctl.disconnect()
        scope.cancel()
        if (::host.isInitialized) host.stop()
    }

    private fun waitState(timeoutMs: Long = 10_000, pred: (ConnState) -> Boolean): ConnState {
        val end = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < end) {
            val s = ctl.state.value
            if (pred(s)) return s
            Thread.sleep(20)
        }
        throw AssertionError("Estado esperado não alcançado; atual: ${ctl.state.value}")
    }

    private fun pairAndConnect(): PairedServer {
        host.cmd("open")
        host.expect("OK open")
        ctl.pair(Endpoint("127.0.0.1", host.port))
        waitState { it is ConnState.AwaitingCode }
        val code = host.expect("PAIR").split(" ")[1]
        // Usuário erra uma vez: o app pede de novo sem abortar.
        ctl.submitCode(if (code == "000000") "111111" else "000000")
        val retry = waitState { it is ConnState.AwaitingCode && it.error != null } as ConnState.AwaitingCode
        assertEquals(2, retry.attemptsLeft)
        ctl.submitCode(code.substring(0, 3) + " " + code.substring(3)) // com espaço, como aparece na tela
        waitState { it is ConnState.AwaitingApproval }
        host.cmd("approve")
        val connected = waitState { it is ConnState.Connected } as ConnState.Connected
        host.expect("SESSION Celular de Integração")
        return connected.server
    }

    @Test
    fun pairing_and_all_command_types_reach_the_windows_server() {
        val server = pairAndConnect()
        assertEquals(1, store.all().size)
        assertEquals(64, Crypto_hex(server.fingerprint).length)

        ctl.moveBy(10.6f, -3.2f)
        ctl.moveBy(10.6f, -3.2f)
        val moves = host.inputs { l -> l.filter { it.k() == "MoveRelative" }.sumOf { it.i("x") } >= 21 }
        assertEquals(21, moves.filter { it.k() == "MoveRelative" }.sumOf { it.i("x") }) // 21.2 -> 21 (fração guardada)
        assertEquals(-6, moves.filter { it.k() == "MoveRelative" }.sumOf { it.i("y") })

        ctl.click(RemoteController.Button.LEFT)
        ctl.click(RemoteController.Button.RIGHT)
        ctl.doubleClick()
        val clicks = host.inputs { l -> l.count { it.k() == "MouseButton" } >= 8 }
        assertEquals(listOf("Left", "Left", "Right", "Right", "Left", "Left", "Left", "Left"), clicks.filter { it.k() == "MouseButton" }.map { it.s("b") })

        ctl.scrollBy(-240f, 0f)
        ctl.scrollBy(0f, 120f)
        host.inputs { l -> l.any { it.k() == "Wheel" && it.i("y") == -240 } && l.any { it.k() == "HWheel" && it.i("x") == 120 } }

        val text = "Ação ç é 😀"
        ctl.typeText(text)
        val typed = host.inputs { l -> l.count { it.k() == "Unicode" && !it.b("up") } >= text.length }
        assertEquals(text, typed.filter { it.k() == "Unicode" && !it.b("up") }.map { it.i("c").toChar() }.joinToString(""))

        ctl.key("c", listOf("ctrl"))
        val ctrlC = host.inputs { l -> l.size >= 4 }
        assertEquals(listOf(0x11, 0x43, 0x43, 0x11), ctrlC.map { it.i("vk") })

        ctl.media("vol_up"); ctl.media("mute"); ctl.media("play_pause")
        ctl.presentation("next"); ctl.presentation("start")
        val keys = host.inputs { l -> l.count { !it.b("up") } >= 5 }
        assertEquals(listOf(0xAF, 0xAD, 0xB3, 0x22, 0x74), keys.filter { !it.b("up") }.map { it.i("vk") })
    }

    @Test
    fun pairing_an_already_paired_computer_just_connects() {
        pairAndConnect()
        ctl.disconnect()
        ctl.pair(Endpoint("127.0.0.1", host.port)) // ex.: "Conectar por IP" de novo
        waitState { it is ConnState.Connected }
        assertEquals(1, store.all().size)
    }

    @Test
    fun pairing_denied_on_computer_is_reported() {
        host.cmd("open"); host.expect("OK open")
        ctl.pair(Endpoint("127.0.0.1", host.port))
        waitState { it is ConnState.AwaitingCode }
        host.expect("PAIR")
        host.cmd("deny")
        val s = waitState { it is ConnState.Failed } as ConnState.Failed
        assertTrue(s.message, s.message.contains("recusado"))
        assertTrue(store.all().isEmpty())
    }

    @Test
    fun pairing_refused_when_window_not_open() {
        ctl.pair(Endpoint("127.0.0.1", host.port))
        val s = waitState { it is ConnState.Failed } as ConnState.Failed
        assertTrue(s.message, s.message.contains("Parear novo dispositivo"))
    }

    @Test
    fun disconnect_by_computer_then_manual_reconnect() {
        val server = pairAndConnect()
        host.cmd("disconnect")
        val s = waitState { it is ConnState.Failed } as ConnState.Failed
        assertEquals("Desconectado pelo computador.", s.message)
        // Comandos com a conexão fechada são descartados, não acumulam.
        ctl.moveBy(500f, 500f); ctl.click()
        ctl.connect(server)
        waitState { it is ConnState.Connected }
        ctl.click()
        val after = host.inputs { l -> l.count { it.k() == "MouseButton" } >= 2 }
        assertTrue("nenhum movimento antigo foi reenviado", after.none { it.k() == "MoveRelative" })
    }

    @Test
    fun automatic_reconnect_after_server_restart() {
        val server = pairAndConnect()
        host.kill() // queda abrupta do servidor (como perder o Wi-Fi)
        waitState(15_000) { it is ConnState.Reconnecting }
        host = Host(dir) // mesma identidade e chaves; porta nova
        ctl.resolveEndpoint = { Endpoint("127.0.0.1", host.port) } // como a descoberta mDNS faria
        waitState(20_000) { it is ConnState.Connected }
        ctl.click()
        host.inputs { l -> l.count { it.k() == "MouseButton" } >= 2 }
        assertEquals(host.port, store.find(server.serverId)!!.port)
    }

    @Test
    fun closing_the_desktop_app_lets_phone_retry() {
        pairAndConnect()
        host.stop() // usuário clicou em "Sair" no PC: o app avisa e o celular pode tentar de novo depois
        waitState(10_000) { it is ConnState.Reconnecting }
    }

    @Test
    fun revoked_on_computer_removes_pairing_on_phone() {
        pairAndConnect()
        host.cmd("revoke")
        val s = waitState { it is ConnState.Failed } as ConnState.Failed
        assertTrue(s.message, s.message.contains("removido"))
        assertTrue(store.all().isEmpty())
    }

    @Test
    fun forget_on_phone_unpairs_on_computer() {
        val server = pairAndConnect()
        ctl.forget(server.serverId)
        assertTrue(store.all().isEmpty())
        // O computador não aceita mais a chave antiga.
        ctl.connect(server)
        val s = waitState { it is ConnState.Failed } as ConnState.Failed
        assertTrue(s.message, s.message.contains("removido") || s.message.contains("Pareie"))
    }

    @Test
    fun changed_certificate_is_rejected_by_pinning() {
        val server = pairAndConnect()
        ctl.disconnect()
        val tampered = PairedServer(server.serverId, server.name, server.host, server.port, ByteArray(32), server.deviceKey, server.pairedAt)
        ctl.autoReconnect = false
        ctl.connect(tampered)
        val s = waitState { it is ConnState.Failed } as ConnState.Failed
        assertTrue(s.message, s.message.contains("certificado"))
    }

    private fun JsonObject.k() = s("k")
    private fun JsonObject.s(n: String) = this[n]!!.jsonPrimitive.content
    private fun JsonObject.i(n: String) = this[n]!!.jsonPrimitive.content.toInt()
    private fun JsonObject.b(n: String) = this[n]!!.jsonPrimitive.content.toBoolean()
    private fun Crypto_hex(b: ByteArray) = com.andremote.core.security.Crypto.hex(b)
}
