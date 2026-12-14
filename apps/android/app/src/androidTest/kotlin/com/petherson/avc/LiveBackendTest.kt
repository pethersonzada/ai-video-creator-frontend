package com.petherson.avc

import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import androidx.activity.ComponentActivity
import androidx.compose.runtime.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import com.petherson.avc.contracts.*
import com.petherson.avc.platform.*
import kotlinx.coroutines.*
import java.io.File
import org.junit.Rule
import org.junit.Test
import org.junit.Assert.*

/** No fake repository: every request traverses TLS, FastAPI, PostgreSQL and the actual worker. */
class LiveBackendTest {
    @get:Rule val compose=createAndroidComposeRule<ComponentActivity>()
    private val context get()=InstrumentationRegistry.getInstrumentation().targetContext
    private fun capture(name:String){
        // Capture even if Compose is not idle (e.g. stalled or failed route).
        InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot()?.let{bmp->
            try{File(context.filesDir,"live-$name.png").outputStream().use{bmp.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it)}}finally{bmp.recycle()}
        }
    }
    private fun waitText(text:String,timeout:Long=30000){
        try{compose.waitUntil(timeoutMillis=timeout){compose.onAllNodes(hasText(text)).fetchSemanticsNodes().isNotEmpty()}}
        catch(e:Throwable){runCatching{capture("failure")};throw AssertionError("Missing expected UI: "+text,e)}
    }
    private fun fill(label:String,value:String){
        compose.onNodeWithText(label).performScrollTo().performTextInput(value)
    }
    @Test fun realRegistrationProductionAndIsolation(){
        val files=context.filesDir
        val factory=IsolatedApi.factory(File(files,"ci-ca.pem").inputStream(),context)
        val vault=SessionVault(context)
        vault.clear()
        val sessions=Sessions(vault,factory)
        val invite=File(files,"ci-invite").readText().trim()
        val password="Isolated-only-password-123"
        val email="creator@example.test"
        var failure by mutableStateOf<String?>(null)
        compose.setContent{
            val state by sessions.state.collectAsState()
            val scope=rememberCoroutineScope()
            AtelierTheme{
                when(val s=state){
                    is SessionState.SignedIn->{val scoped=remember(s.account.accountId){sessions.scopedApi(s.account.accountId)};NativeUi(api=scoped,account=s.account)}
                    SessionState.Checking->androidx.compose.material3.Text("Verificando sessão…")
                    else->LoginScreen(failure,onRegister={e,n,p,i,k->scope.launch{try{sessions.register(e,n,p,i,k)}catch(t:Exception){failure=t.javaClass.simpleName}}}){u,p,k->scope.launch{sessions.login(u,p,k)}}
                }
            }
        }
        compose.onNodeWithText("Criar conta com convite").performScrollTo().performClick()
        fill("Nome","Criador de teste")
        fill("E-mail",email)
        fill("Senha (12 caracteres ou mais)",password)
        fill("Confirmar senha",password)
        fill("Convite",invite)
        compose.onNodeWithText("Manter sessão conectada").performScrollTo().performClick()
        compose.onNodeWithText("Cadastrar").performScrollTo()
        val t=SystemClock.elapsedRealtime()
        compose.onNodeWithText("Cadastrar").performClick()
        waitText("Criar vídeo")
        val loginMs=SystemClock.elapsedRealtime()-t
        capture("workspace")
        val restored=Sessions(vault,factory)
        runBlocking{restored.restore()}
        val owner=(sessions.state.value as SessionState.SignedIn).account
        assertEquals(owner,(restored.state.value as SessionState.SignedIn).account)
        runBlocking{
            sessions.api.configure("groq",ProviderConfig(key="fixture-key-not-real",models=listOf("openai/gpt-oss-20b"),enabled=true,free_attested=true,rpm=20,rpd=50))
        }
        compose.onNodeWithContentDescription("Ideia do vídeo").performTextInput("O sinal no farol")
        compose.onNodeWithContentDescription("Ideia do vídeo").performImeAction()
        compose.onNodeWithText("Suspense").performScrollTo().performClick()
        compose.onNodeWithText("30 s").performScrollTo().performClick()
        val submitAt=SystemClock.elapsedRealtime()
        compose.onNodeWithText("Gerar roteiro").performClick()
        waitText("Roteiro pronto para revisão",60000)
        val outlineMs=SystemClock.elapsedRealtime()-submitAt
        capture("outline")
        compose.onNodeWithText("Editar roteiro").performScrollTo().performClick()
        val script=runBlocking{sessions.api.jobs().first{it.stage=="outline"}.let{sessions.api.job(it.id)}}.result!!.get("production") as kotlinx.serialization.json.JsonObject
        val episode=(script["episodes"] as kotlinx.serialization.json.JsonArray)[0] as kotlinx.serialization.json.JsonObject
        val original=(episode["script"] as kotlinx.serialization.json.JsonPrimitive).content
        val edited=original.trim()+" A luz voltou."
        compose.onNodeWithText("Roteiro do episódio").performScrollTo().performTextReplacement(edited)
        compose.onNodeWithText("Revisar").performScrollTo().performClick()
        capture("edited-script")
        compose.onNodeWithText("Gerar storyboard").performScrollTo().performClick()
        // Verify actual server acceptance and UI route separately; a queued job alone is not success.
        val deadline=SystemClock.elapsedRealtime()+60000
        var episodeJob:JobSnapshot?=null
        while(SystemClock.elapsedRealtime()<deadline){
            episodeJob=runBlocking{sessions.api.jobs().firstOrNull{it.stage=="episode"}}
            if(episodeJob?.terminal==true)break
            SystemClock.sleep(1000)
        }
        val accepted=checkNotNull(episodeJob)
        File(files,"live-stage.txt").writeText("episode_status=${accepted.status}\nepisode_error=${accepted.errorCode}\n")
        assertEquals("episode server status; error="+accepted.errorCode,"succeeded",accepted.status)
        waitText("Storyboard pronto",30000)
        capture("storyboard")
        val job=runBlocking{sessions.api.jobs().first{it.stage=="episode"}.let{sessions.api.job(it.id)}}
        val actual=job.directionContext!!.get("outline") as kotlinx.serialization.json.JsonObject
        assertEquals(edited,(((actual["episodes"] as kotlinx.serialization.json.JsonArray)[0] as kotlinx.serialization.json.JsonObject)["script"] as kotlinx.serialization.json.JsonPrimitive).content)
        compose.onNodeWithText("Salvar na biblioteca").performScrollTo().performClick()
        waitText("Projeto salvo na biblioteca.")
        val saved=runBlocking{sessions.api.saveProject(job.id)}
        assertEquals(saved,runBlocking{sessions.api.saveProject(job.id)})
        // Focused transport regressions: actual committed jobs, corrupted/missing confirmation,
        // encrypted journal reopened through a fresh API and same-key deduplication.
        runBlocking{
            val scoped=sessions.scopedApi(owner.accountId)
            val before=scoped.jobs().size
            for((suffix,theme) in listOf("42" to "CI confirmação inválida","43" to "CI confirmação perdida")){
                val key="00000000-0000-4000-8000-0000000000"+suffix
                val req=ProductionRequest(operation="outline",category="suspense",theme=theme,target="groq",duration=30)
                val first=scoped.submit(req,key)
                val reopened=restored.scopedApi(owner.accountId)
                assertTrue(reopened.pendingOperations().any{it.key==key&&it.jobId==first.id})
                assertEquals(first.id,reopened.recoverPending(key)?.id)
                assertEquals(first.id,reopened.submit(req,SubmissionKeys.newOutline()).id)
                reopened.acknowledgePending(first.id)
                assertFalse(reopened.pendingOperations().any{it.key==key})
                withTimeout(60000){while(!reopened.job(first.id).terminal)delay(250)}
                assertEquals("succeeded",reopened.job(first.id).status)
            }
            assertEquals(before+2,scoped.jobs().size)
        }
        File(files,"live-recovery.txt").writeText("malformed_confirmation=PASS\nlost_confirmation=PASS\nreopened_journal=PASS\nsame_key_deduplication=PASS\n")
        compose.onNodeWithText("Produzir vídeo no servidor").performScrollTo().performClick()
        val renderStarted=SystemClock.elapsedRealtime()
        compose.onNodeWithText("Confirmar produção").performClick()
        waitText("Renderizando frames",120000)
        compose.waitUntil(timeoutMillis=60000){
            compose.onAllNodes(hasText("frames processados",substring=true)).fetchSemanticsNodes().isNotEmpty()
        }
        capture("render-progress")
        // Keep the original 360-second acceptance threshold, but capture functional
        // export evidence even if the performance criterion fails. Never turn a late render into PASS.
        var performanceMissed=false
        val remaining=(360000L-(SystemClock.elapsedRealtime()-renderStarted)).coerceAtLeast(1L)
        try{waitText("MP4 finalizado",remaining)}
        catch(e:AssertionError){
            if(e.cause !is androidx.compose.ui.test.ComposeTimeoutException)throw e
            performanceMissed=true
            File(files,"live-render-performance.txt").writeText("threshold_ms=360000\nperformance=FAIL\n")
            capture("render-slo")
            val diagnosticRemaining=(1_800_000L-(SystemClock.elapsedRealtime()-renderStarted)).coerceAtLeast(1L)
            waitText("MP4 finalizado",diagnosticRemaining)
        }
        val renderElapsed=SystemClock.elapsedRealtime()-renderStarted
        if(renderElapsed>360000L)performanceMissed=true
        File(files,"live-render-performance.txt").writeText("threshold_ms=360000\nrender_to_ui_ms=$renderElapsed\nperformance="+if(performanceMissed)"FAIL\n" else "PASS\n")
        capture("render-complete")
        compose.onNodeWithText("Baixar e reproduzir MP4").performScrollTo().performClick()
        waitText("Sequência",60000)
        capture("player")
        compose.onNodeWithContentDescription("Reproduzir").performScrollTo().performClick()
        compose.waitUntil(timeoutMillis=10000){compose.onAllNodes(hasContentDescription("Pausar")).fetchSemanticsNodes().isNotEmpty()}
        SystemClock.sleep(1000)
        compose.onNodeWithContentDescription("Pausar").performClick()
        val task=runBlocking{checkNotNull(sessions.api.renderFor(job.id))}
        assertTrue(task.exportable)
        assertTrue(task.frames>0)
        assertEquals(task.frames,task.validatedFrames)
        val verified=File(files,"live-production.mp4")
        runBlocking{sessions.api.downloadRender(task,verified)}
        // Click the actual share action and intercept the Android chooser; never send externally.
        val chooser=java.util.concurrent.atomic.AtomicReference<Intent?>()
        val shareMonitor=object:android.app.Instrumentation.ActivityMonitor(){
            override fun onStartActivity(intent:Intent):android.app.Instrumentation.ActivityResult?{
                if(intent.action!=Intent.ACTION_CHOOSER)return null
                @Suppress("DEPRECATION") val inner=intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                chooser.set(inner)
                return android.app.Instrumentation.ActivityResult(android.app.Activity.RESULT_CANCELED,null)
            }
        }
        val shareInstrumentation=InstrumentationRegistry.getInstrumentation()
        shareInstrumentation.addMonitor(shareMonitor)
        try{
            compose.onNodeWithText("Compartilhar MP4").performScrollTo().performClick()
            compose.waitUntil(timeoutMillis=10000){chooser.get()!=null}
            val share=checkNotNull(chooser.get())
            assertEquals(Intent.ACTION_SEND,share.action)
            assertEquals("video/mp4",share.type)
            assertTrue(share.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION!=0)
            assertEquals("content",share.clipData!!.getItemAt(0).uri.scheme)
            capture("share")
        }finally{shareInstrumentation.removeMonitor(shareMonitor)}
        val exported=File(context.cacheDir,"avc-preview/export-test.mp4").apply{writeBytes(byteArrayOf())}
        val target=androidx.core.content.FileProvider.getUriForFile(context,context.packageName+".media",exported)
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val monitor=object:android.app.Instrumentation.ActivityMonitor(){
            override fun onStartActivity(intent:Intent):android.app.Instrumentation.ActivityResult?=if(intent.action==Intent.ACTION_CREATE_DOCUMENT)android.app.Instrumentation.ActivityResult(android.app.Activity.RESULT_OK,Intent().setData(target))else null
        }
        instrumentation.addMonitor(monitor)
        try{
            compose.onNodeWithText("Exportar MP4").performClick()
            waitText("MP4 exportado.",60000)
            capture("export")
            assertEquals(verified.length(),exported.length())
            fun hash(f:File)=java.security.MessageDigest.getInstance("SHA-256").digest(f.readBytes()).toList()
            assertEquals(hash(verified),hash(exported))
        }finally{instrumentation.removeMonitor(monitor);exported.delete()}
        InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot().let{bmp->
            File(files,"live-production.png").outputStream().use{bmp.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it)}
            bmp.recycle()
        }
        val newInvite=runBlocking{sessions.api.invite()}
        runBlocking{
            val api=sessions.api
            assertEquals("Revisado",api.renameProject(saved.id,saved.title,"Revisado").title)
            api.removeProject(saved.id,"Revisado")
            val again=api.saveProject(job.id)
            assertEquals(job.id,api.projects().first{it.id==again.id}.jobId)
            sessions.logout()
            sessions.login(email,password,false)
            assertEquals(owner.accountId,(sessions.state.value as SessionState.SignedIn).account.accountId)
            sessions.logout()
            sessions.register("other@example.test","Outra conta",password,newInvite,false)
            assertTrue(sessions.api.projects().isEmpty())
            try{sessions.api.job(job.id);fail("cross-account job accepted")}catch(e:ApiFailure){assertEquals(404,e.status)}
            try{sessions.api.downloadRender(task,File(files,"forbidden.mp4"));fail("cross-account media accepted")}catch(e:ApiFailure){assertEquals(404,e.status)}
            sessions.logout()
        }
        File(files,"live-measurements.txt").writeText("registration_to_workspace_ms=$loginMs\noutline_submit_to_review_ms=$outlineMs\nmp4_bytes=${task.bytes}\nrender_frames=${task.frames}\nregistration/session/edited_outline/storyboard/render/playback/library/isolation=PASS\n")
        File(files,"live-functional.txt").writeText("render/playback/export/share=PASS\n")
        assertFalse("MP4 missed the original 360-second performance threshold; functional evidence retained",performanceMissed)
    }
}
