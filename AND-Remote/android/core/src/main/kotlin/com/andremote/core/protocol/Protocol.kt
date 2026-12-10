package com.andremote.core.protocol

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.longOrNull

/** Constantes do protocolo AND Remote v1 (ver protocol/PROTOCOL.md). */
object Protocol {
    const val VERSION = 1
    const val DEFAULT_PORT = 47800
    const val PATH = "/andremote/v1"
    const val SERVICE_TYPE = "_andremote._tcp."
    const val MAX_TEXT = 1000
    const val MAX_MOVE = 2000
    const val PING_INTERVAL_MS = 5_000L
    const val DEAD_AFTER_MS = 15_000L
}

/** Mensagem recebida do servidor. */
class Incoming(val obj: JsonObject) {
    val type: String get() = str("t") ?: ""
    fun str(name: String): String? = (obj[name] as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull
    fun long(name: String): Long? = (obj[name] as? JsonPrimitive)?.takeIf { !it.isString }?.longOrNull
    fun bool(name: String): Boolean? = (obj[name] as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull

    override fun toString(): String = obj.toString()

    companion object {
        fun parse(text: String): Incoming? = try {
            val el = Json.parseToJsonElement(text)
            (el as? JsonObject)?.let { o -> Incoming(o).takeIf { it.str("t") != null } }
        } catch (e: Exception) {
            null
        }
    }
}

/** Montagem de mensagens de saída (JSON compacto). */
object Out {
    fun build(type: String, vararg fields: Pair<String, Any?>): String {
        val map = LinkedHashMap<String, JsonElement>()
        map["t"] = JsonPrimitive(type)
        for ((k, v) in fields) map[k] = toJson(v)
        return JsonObject(map).toString()
    }

    private fun toJson(v: Any?): JsonElement = when (v) {
        null -> kotlinx.serialization.json.JsonNull
        is String -> JsonPrimitive(v)
        is Number -> JsonPrimitive(v)
        is Boolean -> JsonPrimitive(v)
        is List<*> -> JsonArray(v.map { toJson(it) })
        else -> throw IllegalArgumentException("Tipo não suportado: ${v::class}")
    }
}

/** Códigos de erro do servidor e a mensagem mostrada ao usuário. */
object Errors {
    fun describe(code: String?, fallback: String?): String = when (code) {
        "pairing_closed" -> "No computador, clique no ícone do AND Remote e escolha \"Parear novo dispositivo\"."
        "pairing_busy" -> "Outro celular está pareando agora. Tente de novo em instantes."
        "pairing_locked" -> "Pareamento bloqueado por 5 minutos após várias tentativas."
        "pair_rejected" -> "O pareamento foi recusado no computador."
        "pair_timeout" -> "O tempo para parear acabou."
        "pair_failed" -> "O pareamento não foi concluído."
        "unknown_device" -> "Este celular foi removido no computador. Pareie de novo."
        "auth_failed" -> "Falha na autenticação. Pareie de novo."
        "auth_locked" -> "Muitas tentativas. Aguarde alguns minutos."
        "replaced" -> "Outra sessão assumiu o controle do computador."
        "rate_limited" -> "Comandos demais em pouco tempo."
        "timeout" -> "O computador encerrou a conexão por inatividade."
        else -> fallback ?: "Erro de comunicação."
    }
}
