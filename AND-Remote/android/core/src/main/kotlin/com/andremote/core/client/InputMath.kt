package com.andremote.core.client

import kotlin.math.hypot
import kotlin.math.min

/** Cálculos de entrada usados pelo touchpad e pelo teclado (puros, testáveis sem Android). */
object InputMath {
    /**
     * Converte o deslocamento do dedo (px da tela do celular, em [dtMs]) em pixels do computador.
     * Sensibilidade multiplica tudo; a aceleração aumenta o ganho em gestos rápidos e mantém precisão nos lentos.
     */
    fun pointerGain(dx: Float, dy: Float, dtMs: Long, sensitivity: Float, acceleration: Boolean): Float {
        val base = 1.6f * sensitivity
        if (!acceleration || dtMs <= 0) return base
        val speed = hypot(dx, dy) / dtMs // px/ms no celular
        val boost = min(2.5f, maxOf(0f, speed - 0.25f) * 1.2f)
        return base * (1f + boost)
    }

    /** Converte deslocamento de dois dedos em unidades da roda do Windows. */
    fun scrollUnits(fingerDeltaPx: Float, speed: Float, invert: Boolean): Float {
        val v = -fingerDeltaPx * 2.4f * speed // arrastar para cima rola para baixo, como num touchpad
        return if (invert) -v else v
    }

    /**
     * Diferença entre o texto anterior e o atual do campo de digitação: quantos Backspaces e o que inserir.
     * Usado na digitação ao vivo (o teclado do celular pode trocar palavras inteiras na autocorreção).
     */
    data class Diff(val backspaces: Int, val insert: String)

    fun diff(old: String, new: String): Diff {
        var p = 0
        val max = min(old.length, new.length)
        while (p < max && old[p] == new[p]) p++
        // Não divide um par substituto (emoji) ao meio.
        if (p > 0 && p < old.length && Character.isLowSurrogate(old[p])) p--
        val removed = old.substring(p)
        val backspaces = removed.codePointCount(0, removed.length)
        return Diff(backspaces, new.substring(p))
    }

    private val keyNames: Set<String> = buildSet {
        ('a'..'z').forEach { add(it.toString()) }
        ('0'..'9').forEach { add(it.toString()) }
    }

    /** Com modificador ativo, um caractere vira atalho (ex.: Ctrl + "c"); null se não houver tecla equivalente. */
    fun shortcutKey(ch: Char): String? = ch.lowercaseChar().toString().takeIf { it in keyNames }
}
