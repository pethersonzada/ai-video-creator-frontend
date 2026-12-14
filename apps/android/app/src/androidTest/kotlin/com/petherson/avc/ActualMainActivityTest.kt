package com.petherson.avc

import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import com.petherson.avc.contracts.*
import com.petherson.avc.platform.*
import kotlinx.coroutines.runBlocking
import java.io.File
import kotlinx.serialization.json.*
import org.junit.Rule
import org.junit.Test
import org.junit.Assert.*

/** Actual MainActivity, real authentication and production API, isolated provider HTTP fixture. */
class ActualMainActivityTest {
    @get:Rule val compose=createEmptyComposeRule()
    private val context get()=InstrumentationRegistry.getInstrumentation().targetContext
    private fun waitText(text:String,timeout:Long=30000){
        compose.waitUntil(timeoutMillis=timeout){compose.onAllNodes(hasText(text)).fetchSemanticsNodes().isNotEmpty()}
    }
    private fun fill(label:String,value:String){compose.onNodeWithText(label).performScrollTo().performTextInput(value)}
    private fun capture(name:String){
        val bmp=InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot()?:return
        try{File(context.filesDir,"activity-$name.png").outputStream().use{bmp.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it)}}finally{bmp.recycle()}
    }
    @Test fun actualActivityRecreatesAndReturnsToStudio(){
        assertEquals("com.petherson.avc.nativepreview",context.packageName)
        val files=context.filesDir
        val vault=SessionVault(context)
        vault.clear()
        val factory=IsolatedApi.factory(File(files,"ci-ca.pem").inputStream(),context)
        val invite=File(files,"ci-invite").readText().trim()
        ActivityScenario.launch(MainActivity::class.java).use{scenario->
            waitText("Criar conta com convite")
            compose.onNodeWithText("Criar conta com convite").performScrollTo().performClick()
            fill("Nome","Criador de teste")
            fill("E-mail","activity@example.test")
            fill("Senha (12 caracteres ou mais)","Isolated-only-password-123")
            fill("Confirmar senha","Isolated-only-password-123")
            fill("Convite",invite)
            compose.onNodeWithText("Manter sessão conectada").performScrollTo().performClick()
            compose.onNodeWithText("Cadastrar").performScrollTo().performClick()
            waitText("Criar vídeo",60000)
            val verification=Sessions(vault,factory)
            runBlocking{verification.restore()}
            val account=(verification.state.value as SessionState.SignedIn).account
            // Configure through the real account screen. Auxiliary client below is read-only verification.
            compose.onNodeWithText("Conta").performClick()
            compose.onNodeWithText("Provedores de IA").performScrollTo().performClick()
            waitText("Groq")
            val configure=compose.onAllNodesWithText("Configurar").onFirst()
            configure.performScrollTo().performClick()
            waitText("openai/gpt-oss-20b")
            fill("Chave de API","fixture-key-not-real")
            compose.onNodeWithText("openai/gpt-oss-20b").performScrollTo().performClick()
            compose.onNodeWithText("Ativar provedor").performScrollTo().performClick()
            compose.onNodeWithText("Confirmo que a conta está limitada ao uso gratuito.").performScrollTo().performClick()
            compose.onNodeWithText("Salvar configuração").performScrollTo().performClick()
            compose.waitUntil(timeoutMillis=30000){compose.onAllNodes(hasText("Ativo")).fetchSemanticsNodes().isNotEmpty()}
            val provider=runBlocking{verification.api.providers().providers.first{it.id=="groq"}}
            assertTrue(provider.enabled && provider.free_attested)
            capture("provider")
            compose.onNodeWithText("Criar").performClick()
            compose.onNodeWithContentDescription("Ideia do vídeo").performTextInput("O sinal no farol")
            compose.onNodeWithContentDescription("Ideia do vídeo").performImeAction()
            compose.onNodeWithText("Suspense").performScrollTo().performClick()
            compose.onNodeWithText("30 s").performScrollTo().performClick()
            compose.onNodeWithText("Gerar roteiro").performClick()
            waitText("Roteiro pronto para revisão",60000)
            val outline=runBlocking{verification.api.jobs().single{it.stage=="outline"}}
            scenario.recreate()
            waitText("Roteiro pronto para revisão",60000)
            capture("outline-recreated")
            val original=runBlocking{verification.api.job(outline.id)}.result!!.getValue("production").jsonObject.getValue("episodes").jsonArray[0].jsonObject.getValue("script").jsonPrimitive.content
            val edited=original.trim()+" A luz voltou."
            val checks=EditorAssertions(compose,scenario)
            checks.editAndReview(edited)
            checks.checked("review_after_recreation"){
                scenario.recreate()
                waitText("Roteiro pronto para revisão",60000)
                checks.assertReviewed(edited)
            }
            checks.checked("generate_enabled_click"){
                compose.onNodeWithText("Gerar storyboard").performScrollTo().assertIsDisplayed().assertIsEnabled().performClick()
            }
            var accepted:JobSnapshot?=null
            checks.checked("episode_http_acceptance"){
                compose.waitUntil(timeoutMillis=15000){
                    accepted=runBlocking{verification.api.jobs().firstOrNull{it.stage=="episode"}}
                    accepted!=null
                }
                assertNotNull("No episode accepted after generation click",accepted)
            }
            checks.checked("storyboard_transition"){waitText("Storyboard pronto",60000)}
            checks.checked("submitted_edited_script"){
                val job=runBlocking{verification.api.job(checkNotNull(accepted).id)}
                assertEquals("succeeded",job.status)
                assertEquals(edited,job.directionContext!!.getValue("outline").jsonObject.getValue("episodes").jsonArray[0].jsonObject.getValue("script").jsonPrimitive.content)
            }
            val board=runBlocking{verification.api.jobs().single{it.stage=="episode"}}
            scenario.recreate()
            waitText("Storyboard pronto",60000)
            capture("storyboard-recreated")
            compose.onNodeWithContentDescription("Voltar ao Estúdio").performClick()
            waitText("Estúdio")
            compose.onNodeWithText("Continuar produção").performScrollTo().performClick()
            waitText("Storyboard pronto",60000)
            capture("reopened")
            val jobs=runBlocking{verification.api.jobs()}
            assertEquals(setOf(outline.id,board.id),jobs.map{it.id}.toSet())
            assertTrue(jobs.all{it.status=="succeeded"})
            assertEquals(account.accountId,runBlocking{verification.api.account()}.accountId)
            File(files,"activity-result.txt").writeText("real_main_activity=PASS\nprovider_ui=PASS\noutline_recreation=PASS\nstoryboard_recreation=PASS\nreturn_studio=PASS\ndeduplication=PASS\n")
            runBlocking{verification.logout()}
        }
    }
}
