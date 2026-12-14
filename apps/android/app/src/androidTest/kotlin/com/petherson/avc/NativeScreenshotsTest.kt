package com.petherson.avc

import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.junit.Rule
import org.junit.Test

class NativeScreenshotsTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    @Test fun captureFixtureScreens() {
        val login = mutableStateOf(true)
        compose.setContent {
            AtelierTheme {
                if (login.value) LoginScreen(null) { _, _, _ -> }
                else NativeUi()
            }
        }
        capture("01-entrar")
        compose.runOnIdle { login.value = false }
        capture("02-criar")
        for ((label, file) in listOf("Estúdio" to "03-estudio", "Projetos" to "04-projetos", "Conta" to "05-conta")) {
            compose.onNodeWithText(label).performClick()
            capture(file)
        }
        compose.onNodeWithText("Perfil").performClick()
        capture("06-perfil")
    }

    private fun capture(name: String) {
        compose.waitForIdle()
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val bitmap = checkNotNull(instrumentation.uiAutomation.takeScreenshot())
        try {
            File(instrumentation.targetContext.filesDir, "$name.png").outputStream().use {
                check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it))
            }
        } finally { bitmap.recycle() }
    }
}
