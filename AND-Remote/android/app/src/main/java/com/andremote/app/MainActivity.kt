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

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val useVolume = presentationVisible && vm.settings.value.volumeKeysForSlides && vm.state.value is ConnState.Connected
        if (useVolume && (event.keyCode == KeyEvent.KEYCODE_VOLUME_DOWN || event.keyCode == KeyEvent.KEYCODE_VOLUME_UP)) {
            if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                vm.controller.presentation(if (event.keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) "next" else "prev")
            }
            return true
        }
        return super.dispatchKeyEvent(event)
    }
}
