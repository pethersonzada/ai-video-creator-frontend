package com.petherson.avc.platform

import android.os.Looper
import android.view.Window
import android.view.WindowManager

/** UI-thread only. Sensitive routes must acquire protection before rendering their content. */
class CaptureWindow(private val window: Window) {
    private var allowed = false
    private var foreground = false
    private var sensitive = true
    init { applyPolicy() }
    fun setPreference(allowed: Boolean) { assertMain(); this.allowed = allowed; applyPolicy() }
    fun setForeground(foreground: Boolean) { assertMain(); this.foreground = foreground; applyPolicy() }
    fun setSensitive(sensitive: Boolean) { assertMain(); this.sensitive = sensitive; applyPolicy() }
    private fun assertMain() { check(Looper.myLooper() == Looper.getMainLooper()) }
    private fun applyPolicy() {
        assertMain()
        if (!allowed || !foreground || sensitive) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
}
