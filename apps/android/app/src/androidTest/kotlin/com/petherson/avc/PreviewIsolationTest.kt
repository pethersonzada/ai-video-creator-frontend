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
    private val instrumentation=InstrumentationRegistry.getInstrumentation()
    private val context=instrumentation.targetContext
    private fun capture(name:String){
        val image=instrumentation.uiAutomation.takeScreenshot()
        try{File(context.filesDir,"demo-$name.png").outputStream().use{image.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it)}}finally{image.recycle()}
    }
    private fun waitText(text:String,ms:Long=15000){
        compose.waitUntil(timeoutMillis=ms){compose.onAllNodes(hasText(text)).fetchSemanticsNodes().isNotEmpty()}
    }
    @Test fun autonomousWorkspaceWithoutFixture(){
        assertEquals("com.petherson.avc.nativepreview",context.packageName)
        assertFalse(File(context.filesDir,"ci-ca.pem").exists())
        assertFalse(File(context.filesDir,"ci-invite").exists())
        ActivityScenario.launch(MainActivity::class.java).use{scenario->
            waitText("DEMONSTRAÇÃO LOCAL · dados simulados\nSem geração real ou acesso ao servidor")
            compose.onNodeWithText("Criar conta com convite").assertDoesNotExist()
            capture("home")
            compose.onNodeWithContentDescription("Ideia do vídeo").performTextInput("Uma estação recebe um sinal")
            compose.onNodeWithContentDescription("Ideia do vídeo").performImeAction()
            compose.onNodeWithText("Simular roteiro").assertIsEnabled().performTouchInput{click()}
            waitText("Roteiro pronto para revisão")
            compose.onNodeWithText("Editar roteiro").performScrollTo().performTouchInput{click()}
            val script="A luz voltou. Joana encontrou o rádio."
            compose.onNodeWithText("Roteiro do episódio").performScrollTo().performTextReplacement(script)
            compose.onNodeWithText("Simular storyboard").assertIsNotEnabled()
            compose.onNodeWithText("Revisar").assertIsDisplayed().performTouchInput{click()}
            compose.onNodeWithText("Roteiro do episódio").assertDoesNotExist()
            compose.onNodeWithText(script).assertExists()
            capture("reviewed")
            scenario.recreate()
            waitText("Roteiro pronto para revisão")
            compose.onNodeWithText(script).assertExists()
            compose.onNodeWithText("Simular storyboard").assertIsEnabled().performScrollTo().performTouchInput{click()}
            waitText("Storyboard pronto")
            compose.onNodeWithText("A luz voltou.").assertExists()
            compose.onNodeWithText("Produzir vídeo no servidor").assertDoesNotExist()
            compose.onNodeWithText("MP4 de exemplo · produzido anteriormente").assertDoesNotExist()
            capture("storyboard")
            compose.onNodeWithText("Salvar na biblioteca").performScrollTo().performClick()
            waitText("Projeto salvo na biblioteca.")
            compose.onNodeWithContentDescription("Voltar ao Estúdio").performClick()
            compose.onNodeWithText("Projetos").performClick()
            waitText("Exemplo · Sinal no farol")
            compose.onNodeWithText("Exemplo · Sinal no farol").performScrollTo().performClick()
            waitText("Abrir produção")
            compose.onNodeWithText("Abrir produção").performScrollTo().performClick()
            waitText("MP4 de exemplo · produzido anteriormente")
            compose.onNodeWithText("Abrir e reproduzir exemplo").performScrollTo().performTouchInput{click()}
            compose.waitUntil(timeoutMillis=20000){compose.onAllNodes(hasContentDescription("Reproduzir")).fetchSemanticsNodes().isNotEmpty()}
            compose.onNodeWithContentDescription("Reproduzir").performScrollTo().performTouchInput{click()}
            compose.waitUntil(timeoutMillis=5000){compose.onAllNodes(hasContentDescription("Pausar")).fetchSemanticsNodes().isNotEmpty()}
            capture("sample-playing")
            compose.onNodeWithContentDescription("Pausar").performClick()
            compose.onNodeWithText("Exportar MP4").assertIsEnabled()
            compose.onNodeWithText("Compartilhar MP4").performScrollTo().assertIsEnabled()
            File(context.filesDir,"demo-result.txt").writeText("offline_demo=PASS\nphysical_review=PASS\nreview_after_recreation=PASS\nlocal_storyboard=PASS\nnew_video_not_claimed=PASS\nsample_playback=PASS\nexport_control=PASS\n")
        }
    }
}
