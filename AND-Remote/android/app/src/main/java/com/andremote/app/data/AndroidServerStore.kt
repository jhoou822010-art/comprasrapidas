package com.andremote.app.data

import androidx.core.content.edit
import android.content.Context
import android.util.Base64
import com.andremote.core.client.PairedServer
import com.andremote.core.client.ServerStore
import com.andremote.core.security.Crypto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONArray
import org.json.JSONObject

/** Computadores pareados em SharedPreferences; a chave de cada um é cifrada com o Android Keystore. */
class AndroidServerStore(context: Context) : ServerStore {
    private val prefs = context.getSharedPreferences("servers", Context.MODE_PRIVATE)
    private val cache = LinkedHashMap<String, PairedServer>()
    private val _servers = MutableStateFlow<List<PairedServer>>(emptyList())
    val servers: StateFlow<List<PairedServer>> = _servers

    init {
        val arr = JSONArray(prefs.getString("list", "[]"))
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            try {
                val key = SecureBox.decrypt(Base64.decode(o.getString("key"), Base64.NO_WRAP))
                val fp = Crypto.fromHex(o.getString("fp")) ?: continue
                cache[o.getString("id")] = PairedServer(o.getString("id"), o.getString("name"), o.getString("host"), o.getInt("port"), fp, key, o.optLong("paired"))
            } catch (e: Exception) {
                // Chave ilegível (ex.: dados restaurados de outro aparelho): o computador precisa ser pareado de novo.
            }
        }
        _servers.value = cache.values.toList()
    }

    @Synchronized override fun all(): List<PairedServer> = cache.values.toList()

    @Synchronized override fun save(server: PairedServer) {
        cache[server.serverId] = server
        persist()
    }

    @Synchronized override fun remove(serverId: String) {
        cache.remove(serverId)
        persist()
    }

    private fun persist() {
        val arr = JSONArray()
        cache.values.forEach { s ->
            arr.put(
                JSONObject()
                    .put("id", s.serverId).put("name", s.name).put("host", s.host).put("port", s.port)
                    .put("fp", Crypto.hex(s.fingerprint))
                    .put("key", Base64.encodeToString(SecureBox.encrypt(s.deviceKey), Base64.NO_WRAP))
                    .put("paired", s.pairedAt),
            )
        }
        prefs.edit { putString("list", arr.toString()) }
        _servers.value = cache.values.toList()
    }
}
