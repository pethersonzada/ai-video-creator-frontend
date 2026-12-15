package com.petherson.avc

import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import androidx.test.core.app.ActivityScenario
import androidx.compose.runtime.*
import androidx.compose.ui.test.*
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.junit4.createEmptyComposeRule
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
    @get:Rule val compose=createEmptyComposeRule()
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
        val invite=File(files,"ci-invite").readText().trim()
        val password="Isolated-only-password-123"
        val email="creator@example.test"
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
        waitText("Criar conta com convite")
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
        val sessions=Sessions(vault,factory)
        runBlocking{sessions.restore()}
        val restored=Sessions(vault,factory)
        runBlocking{restored.restore()}
        val owner=(sessions.state.value as SessionState.SignedIn).account
        assertEquals(owner,(restored.state.value as SessionState.SignedIn).account)
        // Same provider setup already verified in ActualMainActivityTest.
        compose.onNodeWithText("Conta").performClick()
        compose.onNodeWithText("Provedores de IA").performScrollTo().performClick()
        waitText("Groq")
        compose.onAllNodesWithText("Configurar").onFirst().performScrollTo().performClick()
        waitText("openai/gpt-oss-20b")
        fill("Chave de API","fixture-key-not-real")
        compose.onNodeWithText("openai/gpt-oss-20b").performScrollTo().performClick()
        compose.onNodeWithText("Ativar provedor").performScrollTo().performClick()
        compose.onNodeWithText("Confirmo que a conta está limitada ao uso gratuito.").performScrollTo().performClick()
        compose.onNodeWithText("Salvar configuração").performScrollTo().performClick()
        waitText("Ativo",30000)
        assertTrue(runBlocking{sessions.api.providers().providers.first{it.id=="groq"}}.enabled)
        capture("provider")
        compose.onNodeWithText("Criar").performClick()
        compose.onNodeWithContentDescription("Ideia do vídeo").performTextInput("O sinal no farol")
        compose.onNodeWithContentDescription("Ideia do vídeo").performImeAction()
        compose.onNodeWithText("Suspense").performScrollTo().performClick()
        compose.onNodeWithText("30 s").performScrollTo().performClick()
        val submitAt=SystemClock.elapsedRealtime()
        compose.onNodeWithText("Gerar roteiro").performClick()
        waitText("Roteiro pronto para revisão",60000)
        val outlineMs=SystemClock.elapsedRealtime()-submitAt
        scenario.recreate()
        waitText("Roteiro pronto para revisão",60000)
        capture("outline")
        val checks=EditorAssertions(compose,scenario)
        val outline=runBlocking{sessions.api.jobs().single{it.stage=="outline"}}
        val script=runBlocking{sessions.api.job(outline.id)}.result!!.get("production") as kotlinx.serialization.json.JsonObject
        val episode=(script["episodes"] as kotlinx.serialization.json.JsonArray)[0] as kotlinx.serialization.json.JsonObject
        val original=(episode["script"] as kotlinx.serialization.json.JsonPrimitive).content
        val edited=original.trim()+" A luz voltou."
        checks.editAndReview(edited)
        checks.checked("review_after_recreation"){
            scenario.recreate()
            waitText("Roteiro pronto para revisão",60000)
            checks.assertReviewed(edited)
        }
        capture("edited-script")
        val before=runBlocking{sessions.api.jobs().map{it.id}.toSet()}
        checks.checked("generate_enabled_click"){
            compose.onNodeWithText("Gerar storyboard").performScrollTo().assertIsDisplayed().assertIsEnabled().performClick()
        }
        var episodeJob:JobSnapshot?=null
        checks.checked("episode_http_acceptance"){
            compose.waitUntil(timeoutMillis=15000){
                episodeJob=runBlocking{sessions.api.jobs().firstOrNull{it.stage=="episode"&&it.id !in before}}
                episodeJob!=null
            }
            assertNotNull("No new episode accepted after enabled generation click",episodeJob)
        }
        val acceptedId=requireNotNull(episodeJob).id
        checks.checked("episode_backend_completion"){
            compose.waitUntil(timeoutMillis=60000){
                episodeJob=runBlocking{sessions.api.job(acceptedId)}
                episodeJob?.terminal==true
            }
            val accepted=requireNotNull(episodeJob)
            File(files,"live-stage.txt").writeText("episode_status=${accepted.status}\nepisode_error=${accepted.errorCode}\n")
            assertEquals("Episode terminal status; error="+accepted.errorCode,"succeeded",accepted.status)
        }
        checks.checked("storyboard_transition"){waitText("Storyboard pronto",30000)}
        checks.checked("storyboard_recreation"){
            scenario.recreate()
            waitText("Storyboard pronto",60000)
        }
        capture("storyboard")
        val job=runBlocking{sessions.api.job(acceptedId)}
        checks.checked("submitted_edited_script"){
            val actual=job.directionContext!!.get("outline") as kotlinx.serialization.json.JsonObject
            assertEquals(edited,(((actual["episodes"] as kotlinx.serialization.json.JsonArray)[0] as kotlinx.serialization.json.JsonObject)["script"] as kotlinx.serialization.json.JsonPrimitive).content)
        }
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
        // Poll the real read-only API at a bounded cadence, not just a success label.
        // The UI must still show real progress and completion; API observation cannot replace it.
        val observedFrames=linkedSetOf<Int>()
        val progressEvidence=File(files,"live-ui-progress.txt")
        progressEvidence.writeText("clock=explicit_compose_advance; deadline=real_monotonic\n")
        val frameText=Regex("""(\d+) de (\d+) frames processados""")
        var performanceMissed=false
        var completed:RenderTask?=null
        var last:RenderTask?=null
        val acceptance=renderStarted+360000L
        val diagnosticDeadline=renderStarted+1_800_000L
        fun saveTerminal(task:RenderTask){
            val state=task.state
            val error=task.error?.takeIf{it.matches(Regex("[a-z_]{1,64}"))}?:"none"
            File(files,"live-render-terminal.txt").writeText(
                "state=$state\nerror=$error\nphase=${task.phase}\nprocessed=${task.processedFrames}\nencoded=${task.frames}\nvalidated=${task.validatedFrames}\nelapsed_seconds=${task.elapsedSeconds}\n")
        }
        while(SystemClock.elapsedRealtime()<diagnosticDeadline){
            // Compose's effect scheduler may use virtual time under instrumentation.
            // Advance only the UI clock; worker progress and SLO remain real wall time.
            compose.mainClock.advanceTimeBy(5000L)
            val task=try{runBlocking{sessions.api.renderFor(job.id)}}catch(e:ApiFailure){
                if(e.status==401||e.status==403)throw e
                null
            }
            if(task!=null){
                last=task
                if(task.state in setOf("failed","cancelled","interrupted")){
                    saveTerminal(task)
                    File(files,"live-functional.txt").writeText("render=FAIL\nplayback=NOT_REACHED\nexport=NOT_REACHED\nshare=NOT_REACHED\n")
                    File(files,"live-render-performance.txt").writeText("threshold_ms=360000\nperformance=FAIL\nterminal=${task.state}\n")
                    capture("failure")
                    throw AssertionError("Terminal render: ${task.state}; error=${task.error}; phase=${task.phase}")
                }
                if(task.state=="completed"){
                    saveTerminal(task)
                    completed=task
                    break
                }
            }
            val nodes=compose.onAllNodes(hasText("frames processados",substring=true)).fetchSemanticsNodes()
            for(node in nodes){
                for(label in node.config.getOrNull(SemanticsProperties.Text).orEmpty()){
                    val match=frameText.find(label.text)?:continue
                    val done=match.groupValues[1].toInt()
                    val total=match.groupValues[2].toInt()
                    if(task!=null && done in 1 until total && total==task.plannedFrames && observedFrames.add(done)){
                        progressEvidence.appendText("ui_processed=$done ui_planned=$total api_processed=${task.processedFrames} elapsed_ms=${SystemClock.elapsedRealtime()-renderStarted}\n")
                        if(observedFrames.size==1)capture("render-progress")
                    }
                }
            }
            if(!performanceMissed&&SystemClock.elapsedRealtime()>=acceptance){
                performanceMissed=true
                File(files,"live-render-performance.txt").writeText("threshold_ms=360000\nperformance=FAIL\n")
                capture("render-slo")
            }
            SystemClock.sleep(2000)
        }
        if(completed==null){
            last?.let{saveTerminal(it)}
            capture("failure")
            throw AssertionError("Render did not complete within diagnostic deadline")
        }
        // Preserve terminal, playback and export evidence even when progress observation fails.
        // The progress assertion remains mandatory at the end of the journey.
        progressEvidence.appendText("positive_distinct_samples=${observedFrames.size}\n")
        val uiDeadline=SystemClock.elapsedRealtime()+15000L
        while(SystemClock.elapsedRealtime()<uiDeadline &&
            compose.onAllNodes(hasText("MP4 finalizado")).fetchSemanticsNodes().isEmpty()){
            compose.mainClock.advanceTimeBy(5000L)
            SystemClock.sleep(250)
        }
        waitText("MP4 finalizado",1000)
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
            exported.copyTo(File(files,"live-exported.mp4"),overwrite=true)
            File(files,"live-export.txt").writeText("export_digest_matches_server=PASS\n")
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
        assertTrue("Real UI frame progress not observed at two increasing intermediate counts; functional evidence retained",
            observedFrames.zipWithNext().any{(a,b)->b>a})
        assertFalse("MP4 missed the original 360-second performance threshold; functional evidence retained",performanceMissed)
        }
    }
}
