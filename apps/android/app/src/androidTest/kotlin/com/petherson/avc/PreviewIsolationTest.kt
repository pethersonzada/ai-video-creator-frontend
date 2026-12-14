package com.petherson.avc

import android.app.Activity
import android.app.Instrumentation
import android.content.Intent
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
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val image=instrumentation.uiAutomation.takeScreenshot()
        try{File(context.filesDir,"demo-$name.png").outputStream().use{image.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it)}}finally{image.recycle()}
    }
    private fun waitText(text:String,ms:Long=15000){
        compose.waitUntil(timeoutMillis=ms){compose.onAllNodes(hasText(text)).fetchSemanticsNodes().isNotEmpty()}
    }
    @Test fun autonomousWorkspaceWithoutFixture(){
        assertTrue(context.packageName in setOf("com.petherson.avc.nativepreview","com.petherson.avc.nativepreview.offline.p1"))
        if(context.packageName.endsWith(".offline.p1")){
            assertEquals(android.content.pm.PackageManager.PERMISSION_DENIED,context.packageManager.checkPermission(android.Manifest.permission.INTERNET,context.packageName))
        }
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
            compose.onNodeWithText("Cena 1").performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("A luz voltou.").assertIsDisplayed()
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
            val export=File(context.cacheDir,"avc-preview/demo-export.mp4").apply{parentFile?.mkdirs();writeBytes(byteArrayOf())}
            val uri=androidx.core.content.FileProvider.getUriForFile(context,context.packageName+".media",export)
            val monitor=object:Instrumentation.ActivityMonitor(){
                override fun onStartActivity(intent:Intent):Instrumentation.ActivityResult? =
                    if(intent.action==Intent.ACTION_CREATE_DOCUMENT)Instrumentation.ActivityResult(Activity.RESULT_OK,Intent().setData(uri)) else null
            }
            instrumentation.addMonitor(monitor)
            try{
                compose.onNodeWithText("Exportar MP4").assertIsEnabled().performTouchInput{click()}
                waitText("MP4 exportado.",60000)
                val hash=java.security.MessageDigest.getInstance("SHA-256").digest(export.readBytes()).joinToString(""){"%02x".format(it)}
                assertEquals("bb14baf547fbee6a3fec348a02e275717354cc04a1c24e36f669764a1ffcc422",hash)
                export.copyTo(File(context.filesDir,"demo-exported.mp4"),overwrite=true)
                capture("export")
            }finally{instrumentation.removeMonitor(monitor);export.delete()}
            val chooser=java.util.concurrent.atomic.AtomicReference<Intent?>()
            val shareMonitor=object:Instrumentation.ActivityMonitor(){
                override fun onStartActivity(intent:Intent):Instrumentation.ActivityResult?{
                    if(intent.action!=Intent.ACTION_CHOOSER)return null
                    @Suppress("DEPRECATION") val inner=intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                    chooser.set(inner)
                    return Instrumentation.ActivityResult(Activity.RESULT_CANCELED,null)
                }
            }
            instrumentation.addMonitor(shareMonitor)
            try{
                compose.onNodeWithText("Compartilhar MP4").performScrollTo().assertIsEnabled().performTouchInput{click()}
                compose.waitUntil(timeoutMillis=10000){chooser.get()!=null}
                val share=checkNotNull(chooser.get())
                assertEquals(Intent.ACTION_SEND,share.action);assertEquals("video/mp4",share.type)
                assertEquals("content",share.clipData!!.getItemAt(0).uri.scheme)
                assertTrue(share.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION!=0)
                capture("share")
            }finally{instrumentation.removeMonitor(shareMonitor)}
            File(context.filesDir,"demo-result.txt").writeText("offline_demo=PASS\nphysical_review=PASS\nreview_after_recreation=PASS\nlocal_storyboard=PASS\nnew_video_not_claimed=PASS\nsample_playback=PASS\nsample_export=PASS\nsample_share_intent=PASS\n")
        }
    }
}
