package com.petherson.avc

import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.semantics.SemanticsProperties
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
        compose.runOnUiThread { compose.activity.enableEdgeToEdge() }
        compose.setContent {
            AtelierTheme {
                if (login.value) LoginScreen(null) { _, _, _ -> }
                else NativeUi()
            }
        }
        capture("01-entrar", "Entrar")
        compose.runOnIdle { login.value = false }
        capture("02-criar", "Criar vídeo")
        for ((label, file) in listOf("Estúdio" to "03-estudio", "Projetos" to "04-projetos", "Conta" to "05-conta")) {
            compose.onNodeWithText(label).performClick()
            capture(file, if (label == "Conta") "Minha conta" else label)
        }
        compose.onNodeWithText("Perfil").performClick()
        compose.onNodeWithText("Voltar para Minha conta").assertIsDisplayed()
        capture("06-perfil", "Perfil")
    }

    private fun capture(name: String, heading: String) {
        compose.onNode(hasText(heading) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)).assertIsDisplayed()
        compose.waitForIdle()
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.uiAutomation.waitForIdle(500, 5000)
        val bitmap = checkNotNull(instrumentation.uiAutomation.takeScreenshot())
        try {
            File(instrumentation.targetContext.filesDir, "$name.png").outputStream().use {
                check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it))
            }
        } finally { bitmap.recycle() }
    }
}
