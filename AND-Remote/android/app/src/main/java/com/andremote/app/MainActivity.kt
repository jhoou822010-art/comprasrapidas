package com.andremote.app

import android.os.Bundle
import android.view.KeyEvent
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import com.andremote.app.ui.AndRemoteRoot
import com.andremote.app.ui.MainViewModel
import com.andremote.core.client.ConnState

class MainActivity : ComponentActivity() {
    private val vm: MainViewModel by viewModels()

    /** Verdadeiro enquanto a tela de apresentação está aberta (para os botões de volume avançarem slides). */
    @Volatile var presentationVisible = false

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContent { AndRemoteRoot(vm, this) }
    }

    override fun onStart() {
        super.onStart()
        vm.startDiscovery()
    }

    override fun onStop() {
        super.onStop()
        vm.stopDiscovery()
    }

    private fun volumeForSlides(keyCode: Int): Boolean =
        (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN || keyCode == KeyEvent.KEYCODE_VOLUME_UP) &&
            presentationVisible && vm.settings.value.volumeKeysForSlides && vm.state.value is ConnState.Connected

    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        if (!volumeForSlides(keyCode)) return super.onKeyDown(keyCode, event)
        if (event.repeatCount == 0) vm.controller.presentation(if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) "next" else "prev")
        return true // consome a tecla: o volume do celular não muda enquanto controla slides
    }

    override fun onKeyUp(keyCode: Int, event: KeyEvent): Boolean =
        volumeForSlides(keyCode) || super.onKeyUp(keyCode, event)
}
