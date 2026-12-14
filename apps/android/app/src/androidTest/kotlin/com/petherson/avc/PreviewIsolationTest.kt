package com.petherson.avc

import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import org.junit.Rule
import org.junit.Test
import org.junit.Assert.*
import java.io.File

class PreviewIsolationTest {
    @get:Rule val compose=createEmptyComposeRule()
    @Test fun missingFixtureCannotOpenProductionSession(){
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        assertEquals("com.petherson.avc.nativepreview",context.packageName)
        assertFalse(File(context.filesDir,"ci-ca.pem").exists())
        assertFalse(File(context.filesDir,"ci-invite").exists())
        ActivityScenario.launch(MainActivity::class.java).use{
            compose.onNodeWithText("Ambiente local necessário").assertIsDisplayed()
            compose.onNodeWithText("Criar conta com convite").assertDoesNotExist()
            compose.onNodeWithText("Entrar").assertDoesNotExist()
            val image=instrumentation.uiAutomation.takeScreenshot()
            try{File(context.filesDir,"preview-isolation.png").outputStream().use{image.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it)}}finally{image.recycle()}
        }
    }
}
