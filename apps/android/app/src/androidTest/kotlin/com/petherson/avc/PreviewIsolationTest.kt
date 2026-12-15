package com.petherson.avc

import android.app.Activity
import android.app.Instrumentation
import android.content.Intent
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import androidx.compose.ui.test.*
import androidx.compose.ui.semantics.SemanticsProperties
import android.graphics.Bitmap
import android.graphics.Rect
import java.security.MessageDigest
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import org.junit.Rule
import org.junit.Test
import org.junit.Assert.*
import java.io.File

class PreviewIsolationTest {
    @get:Rule val compose=createEmptyComposeRule()
    private val instrumentation=InstrumentationRegistry.getInstrumentation()
    private val context=instrumentation.targetContext
    private fun capture(name:String,anchor:String?=null){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        // UIAutomator waits for accessibility idle; the Compose clock alone does not ensure
        // the native compositor or VideoView surface has presented a frame.
        instrumentation.uiAutomation.waitForIdle(200,5000)
        // Semantics can advance before the surface compositor presents the destination.
        // Wait real time, then recheck the named destination before and after the screenshot.
        anchor?.let{compose.onNodeWithText(it).assertIsDisplayed()}
        android.os.SystemClock.sleep(1000)
        instrumentation.waitForIdleSync()
        instrumentation.uiAutomation.waitForIdle(250,5000)
        anchor?.let{compose.onNodeWithText(it).assertIsDisplayed()}
        val image=checkNotNull(instrumentation.uiAutomation.takeScreenshot())
        try{
            val colors=HashSet<Int>()
            for(y in 0 until image.height step 16)for(x in 0 until image.width step 16)colors.add(image.getPixel(x,y) and 0xFFFFFF)
            assertTrue("Blank screenshot: "+name,colors.size>30)
            anchor?.let{compose.onNodeWithText(it).assertIsDisplayed()}
            File(context.filesDir,"demo-$name.png").outputStream().use{assertTrue(image.compress(Bitmap.CompressFormat.PNG,100,it))}
        }finally{image.recycle()}
    }
    private fun waitText(text:String,ms:Long=15000){
        compose.waitUntil(timeoutMillis=ms){compose.onAllNodes(hasText(text)).fetchSemanticsNodes().isNotEmpty()}
    }
    @Test fun autonomousWorkspaceWithoutFixture(){
        assertTrue(context.packageName in setOf("com.petherson.avc.nativepreview","com.petherson.avc.nativepreview.offline.p2"))
        if(context.packageName.endsWith(".offline.p2")){
            assertEquals(android.content.pm.PackageManager.PERMISSION_DENIED,context.packageManager.checkPermission(android.Manifest.permission.INTERNET,context.packageName))
        }
        assertFalse(File(context.filesDir,"ci-ca.pem").exists())
        assertFalse(File(context.filesDir,"ci-invite").exists())
        ActivityScenario.launch(MainActivity::class.java).use{scenario->
            waitText("DEMONSTRAÇÃO LOCAL · dados simulados\nSem geração real ou acesso ao servidor")
            compose.onNodeWithText("Criar conta com convite").assertDoesNotExist()
            compose.onNodeWithText("Mesa de Montagem").assertIsDisplayed()
            compose.onNodeWithText("Sinal no farol").assertIsDisplayed()
            compose.onNodeWithText("Assistir exemplo").assertIsDisplayed()
            capture("home")
            compose.onNodeWithContentDescription("Ideia do vídeo").performTextInput("Uma estação recebe um sinal")
            compose.onNodeWithContentDescription("Ideia do vídeo").performImeAction()
            compose.onNodeWithText("Simular roteiro").assertIsEnabled().performTouchInput{click()}
            waitText("Roteiro pronto para revisão")
            compose.onNodeWithText("Editar roteiro").performScrollTo().performTouchInput{click()}
            val script="A luz voltou. Joana encontrou o rádio."
            compose.onNodeWithText("Roteiro do episódio").performScrollTo().performTextReplacement(script)
            compose.onNodeWithText("Simular storyboard").assertIsNotEnabled()
            capture("editor")
            compose.onNodeWithText("Revisar").assertIsDisplayed().performTouchInput{click()}
            compose.onNodeWithText("Roteiro do episódio").assertDoesNotExist()
            compose.onNodeWithText(script).assertExists()
            capture("reviewed",script)
            scenario.recreate()
            waitText("Roteiro pronto para revisão")
            compose.onNodeWithText(script).assertExists()
            compose.onNodeWithText("Simular storyboard").assertIsEnabled().performScrollTo().performTouchInput{click()}
            waitText("Storyboard pronto")
            compose.onNodeWithText("A luz voltou.").assertExists()
            compose.onNodeWithText("Produzir vídeo no servidor").assertDoesNotExist()
            compose.onNodeWithText("MP4 de exemplo · produzido anteriormente").assertDoesNotExist()
            compose.onNodeWithText("Cena 1").performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("A luz voltou.").performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("Plano geral").assertIsDisplayed()
            capture("storyboard","Plano geral")
            compose.onNodeWithText("Salvar na biblioteca").performScrollTo().performClick()
            waitText("Projeto salvo na biblioteca.")
            compose.onNodeWithContentDescription("Voltar ao Estúdio").performClick()
            waitText("Continue produzindo")
            compose.onNodeWithText("Continue produzindo").assertIsDisplayed()
            capture("studio","Continue produzindo")
            compose.onNodeWithText("Conta").performClick()
            waitText("Minha conta")
            compose.onNodeWithText("Minha conta").assertIsDisplayed()
            capture("account")
            compose.onNodeWithText("Projetos").performClick()
            waitText("Exemplo · Sinal no farol")
            compose.onNodeWithText("Exemplo · Sinal no farol").performScrollTo().assertIsDisplayed()
            capture("projects")
            compose.onNodeWithText("Exemplo · Sinal no farol").performScrollTo().performClick()
            waitText("Abrir produção")
            compose.onNodeWithText("Abrir produção").performScrollTo().performClick()
            waitText("MP4 de exemplo · produzido anteriormente")
            compose.onNodeWithText("Abrir e reproduzir exemplo").performScrollTo().assertIsDisplayed()
            capture("sample-ready","Abrir e reproduzir exemplo")
            compose.onNodeWithText("Abrir e reproduzir exemplo").performScrollTo().performTouchInput{click()}
            compose.waitUntil(timeoutMillis=20000){compose.onAllNodes(hasContentDescription("Reproduzir")).fetchSemanticsNodes().isNotEmpty()}
            compose.onNodeWithContentDescription("Reproduzir").performScrollTo().performTouchInput{click()}
            compose.waitUntil(timeoutMillis=5000){compose.onAllNodes(hasContentDescription("Pausar")).fetchSemanticsNodes().isNotEmpty()}
            val monitorHashes=HashSet<String>()
            for(second in listOf(6,15,25)){
                val position=compose.onNodeWithContentDescription("Posição do vídeo")
                compose.waitUntil(timeoutMillis=40000){
                    val time=position.fetchSemanticsNode().config.getOrElse(SemanticsProperties.StateDescription){ "00:00" }.split(":")
                    time.size==2&&(time[0].toInt()*60+time[1].toInt())>=second
                }
                compose.onNodeWithContentDescription("Pausar").performClick()
                compose.onNodeWithTag("player-monitor").performScrollTo().assertIsDisplayed()
                compose.waitForIdle();instrumentation.waitForIdleSync()
                val bounds=compose.onNodeWithTag("player-monitor").fetchSemanticsNode().boundsInRoot
                val image=checkNotNull(instrumentation.uiAutomation.takeScreenshot())
                try{
                    val x0=bounds.left.toInt().coerceIn(0,image.width-1);val y0=bounds.top.toInt().coerceIn(0,image.height-1)
                    val x1=bounds.right.toInt().coerceIn(x0+1,image.width);val y1=bounds.bottom.toInt().coerceIn(y0+1,image.height)
                    val colors=HashSet<Int>();val hash=MessageDigest.getInstance("SHA-256")
                    for(y in y0 until y1 step 8)for(x in x0 until x1 step 8){
                        val c=image.getPixel(x,y);colors.add(c and 0xffffff)
                        hash.update(byteArrayOf((c shr 16).toByte(),(c shr 8).toByte(),c.toByte()))
                    }
                    assertTrue("Monitor blank at "+second,colors.size>20)
                    assertTrue("Repeated monitor frame",monitorHashes.add(hash.digest().joinToString(""){"%02x".format(it)}))
                    File(context.filesDir,"demo-player-"+second.toString().padStart(2,'0')+".png").outputStream().use{assertTrue(image.compress(Bitmap.CompressFormat.PNG,100,it))}
                }finally{image.recycle()}
                if(second!=25)compose.onNodeWithContentDescription("Reproduzir").performScrollTo().performTouchInput{click()}
            }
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
            File(context.filesDir,"demo-result.txt").writeText("capture_content=PASS\noffline_demo=PASS\nphysical_review=PASS\nreview_after_recreation=PASS\nlocal_storyboard=PASS\nnew_video_not_claimed=PASS\nsample_playback=PASS\nsample_export=PASS\nsample_share_intent=PASS\n")
        }
    }
}
