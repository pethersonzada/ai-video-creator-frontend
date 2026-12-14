package com.petherson.avc

import android.graphics.Bitmap
import android.os.SystemClock
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.platform.app.InstrumentationRegistry
import com.petherson.avc.contracts.*
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import java.io.File
import org.junit.Rule
import org.junit.Test

class NativeScreenshotsTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()
    private val signatures = mutableSetOf<Long>()

    @Test fun captureFixtureScreens() {
        val login = mutableStateOf(true)
        val api = ScreenshotRepository()
        compose.runOnUiThread { compose.activity.enableEdgeToEdge() }
        compose.setContent {
            AtelierTheme {
                if (login.value) LoginScreen(null, onGoogle = {}, onReturn={},onRegister={_,_,_,_,_->}) { _, _, _ -> }
                else NativeUi(api = api, account = Account("fixture", "demo", "demo@example.test", "Conta de demonstração"))
            }
        }
        capture("01-entrar", "Entrar")
        compose.runOnIdle { login.value = false }
        compose.onNodeWithContentDescription("Ideia do vídeo").performTextInput("Uma estação isolada recebe um sinal misterioso")
        compose.onNodeWithContentDescription("Ideia do vídeo").performImeAction()
        compose.waitForIdle()
        capture("02-criar", "Criar vídeo")
        compose.onNodeWithText("Estúdio").performClick()
        compose.onNodeWithText("Continuar produção").performClick()
        compose.waitUntil(timeoutMillis=5000){compose.onAllNodes(hasText("MP4 finalizado")).fetchSemanticsNodes().isNotEmpty()}
        compose.onNodeWithText("Baixar e reproduzir MP4").performScrollTo().performClick()
        compose.waitUntil(timeoutMillis=20000){compose.onAllNodes(hasText("Sequência")).fetchSemanticsNodes().isNotEmpty()}
        compose.onNodeWithContentDescription("Reproduzir").performScrollTo().assertIsDisplayed()
        compose.onNodeWithContentDescription("Reproduzir").performClick()
        compose.waitUntil(timeoutMillis=5000){compose.onAllNodes(hasContentDescription("Pausar")).fetchSemanticsNodes().isNotEmpty()}
        SystemClock.sleep(800)
        compose.onNodeWithContentDescription("Pausar").performClick()
        capture("07-producao", "Produção")
        compose.onNodeWithText("Cena 1").performScrollTo().assertIsDisplayed()
        capture("08-storyboard", "Produção")
        compose.onNodeWithText("Editar direção").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Exportar MP4").assertIsDisplayed()
        compose.onNodeWithContentDescription("Voltar ao Estúdio").performClick()
        compose.waitUntil(timeoutMillis=5000){compose.onAllNodes(hasText("Reproduzir vídeo")).fetchSemanticsNodes().isNotEmpty()}
        capture("03-estudio", "Estúdio")
        for ((label, file) in listOf("Projetos" to "04-projetos", "Conta" to "05-conta")) {
            compose.onNodeWithText(label).performClick()
            capture(file, if (label == "Conta") "Minha conta" else label)
        }
        compose.onNodeWithText("Perfil").performScrollTo().performClick()
        compose.onNodeWithText("Conta de demonstração").assertIsDisplayed()
        capture("06-perfil", "Perfil")
        for ((label,file) in listOf("Provedores de IA" to "09-provedores","Consumo" to "10-consumo","Notificações" to "11-notificacoes","Preferências" to "12-preferencias","Atualizações" to "13-atualizador","Sobre o aplicativo" to "14-sobre")) {
            compose.onNodeWithContentDescription("Voltar para Minha conta").performClick()
            compose.onNodeWithText(label).performScrollTo().performClick()
            if(label=="Notificações") compose.waitUntil(timeoutMillis=5000){compose.onAllNodes(hasText("Notificações de tarefas")).fetchSemanticsNodes().isNotEmpty()}
            if(label=="Atualizações") compose.waitUntil(timeoutMillis=10000){compose.onAllNodes(hasText("Versão instalada")).fetchSemanticsNodes().isNotEmpty()}
            capture(file,label)
        }
    }

    @Test fun deviceRenderingIsAvailableWithoutRemoteWorker() {
        compose.setContent {
            AtelierTheme {
                NativeUi(api = ScreenshotRepository(device = true), account = Account("fixture", "demo"))
            }
        }
        compose.onNodeWithText("Estúdio").performClick()
        compose.onNodeWithText("Continuar produção").performClick()
        compose.waitUntil(timeoutMillis = 5000) {
            compose.onAllNodes(hasText("Produzir vídeo no aparelho")).fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Produzir vídeo no aparelho").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Abrir MP4 salvo no aparelho").performScrollTo().assertIsDisplayed()
    }

    @Test fun libraryRenameRemoveAndSaveAgain(){
        val api=ScreenshotRepository()
        compose.setContent{AtelierTheme{NativeUi(api=api,account=Account("fixture","demo"))}}
        compose.onNodeWithText("Projetos").performClick()
        compose.waitUntil(timeoutMillis=5000){compose.onAllNodes(hasText("A estação na chuva")).fetchSemanticsNodes().isNotEmpty()}
        compose.onAllNodes(hasContentDescription("Opções do projeto"))[0].performClick()
        compose.onNodeWithText("Renomear").performClick()
        compose.onNodeWithContentDescription("Nome do projeto").performTextReplacement("Estação revisada")
        compose.onNodeWithText("Salvar nome").performClick()
        compose.waitUntil(timeoutMillis=5000){compose.onAllNodes(hasText("Estação revisada")).fetchSemanticsNodes().isNotEmpty()}
        compose.onAllNodes(hasContentDescription("Opções do projeto"))[0].performClick()
        compose.onNodeWithText("Remover da biblioteca").performClick()
        compose.onNodeWithText("Manter").performClick()
        compose.onNodeWithText("Estação revisada").assertIsDisplayed()
        compose.onAllNodes(hasContentDescription("Opções do projeto"))[0].performClick()
        compose.onNodeWithText("Remover da biblioteca").performClick()
        compose.onNodeWithText("Remover").performClick()
        compose.waitUntil(timeoutMillis=5000){compose.onAllNodes(hasText("Estação revisada")).fetchSemanticsNodes().isEmpty()}
        compose.onNodeWithText("Estúdio").performClick()
        compose.onNodeWithText("Continuar produção").performClick()
        compose.waitUntil(timeoutMillis=5000){compose.onAllNodes(hasText("Salvar na biblioteca")).fetchSemanticsNodes().isNotEmpty()}
        compose.onNodeWithText("Salvar na biblioteca").performScrollTo().performClick()
        compose.onNodeWithContentDescription("Voltar ao Estúdio").performClick()
        compose.onNodeWithText("Projetos").performClick()
        compose.waitUntil(timeoutMillis=5000){compose.onAllNodes(hasText("A estação na chuva")).fetchSemanticsNodes().isNotEmpty()}
        compose.onNodeWithText("A estação na chuva").assertIsDisplayed()
    }

    private fun contentSignature(bitmap: Bitmap): Long {
        // Ignore the clock and navigation bar; compare only the rendered app.
        var hash = 1125899906842597L
        for (y in bitmap.height / 8 until bitmap.height * 7 / 8 step 12)
            for (x in 0 until bitmap.width step 12)
                hash = hash * 31 + bitmap.getPixel(x, y)
        return hash
    }

    private fun capture(name: String, heading: String) {
        compose.onNode(hasText(heading) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)).assertIsDisplayed()
        compose.waitForIdle()
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.uiAutomation.waitForIdle(500, 5000)
        repeat(12) {
            instrumentation.waitForIdleSync()
            SystemClock.sleep(250)
            val bitmap = checkNotNull(instrumentation.uiAutomation.takeScreenshot())
            try {
                if (signatures.add(contentSignature(bitmap))) {
                    File(instrumentation.targetContext.filesDir, "$name.png").outputStream().use {
                        check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it))
                    }
                    return
                }
            } finally { bitmap.recycle() }
        }
        error("Screenshot did not change: $name")
    }
}

/** Deterministic UI-only account fixture; the video is actual synthetic Atelier/Kokoro output, never private production media. */
private class ScreenshotRepository(private val device: Boolean = false) : ProductionRepository, RenderRepository, DeviceRenderRepository, ProjectLibraryRepository {
    private val ident = "550e8400-e29b-41d4-a716-446655440000"
    private val clip=File(InstrumentationRegistry.getInstrumentation().targetContext.filesDir,"atelier-fixture.mp4")
    private val clipDigest="86cf14f5ba792848ccecdebed0d57f1be18cd643df40e42b5ec7b571436c42cf"
    private val direction = JobSnapshot(ident, "multi", status = "succeeded", stage = "episode", title="A estação na chuva",
        directionContext=Json.decodeFromString<JsonObject>("""{"category":"suspense","theme":"A estação na chuva","duration":45,"parts":1,"target":"auto","episode":0,"outline":{"narratorVoice":"pm_santa","world":"city","genre":"suspense","episodes":[{"title":"Parte 1","script":"A luz apareceu na estação."}]}}"""),
        result = Json.decodeFromString<JsonObject>("""{"operation":"episode","production":{"title":"A estação na chuva","scenes":[{"label":"Estação","shots":[{"line":"Uma luz apareceu na estação."},{"line":"Joana seguiu o sinal do rádio."}]},{"label":"Painel de energia","shots":[{"line":"Ela encontrou o interruptor."}]}]}}"""))
    override suspend fun capabilities() = ProductionCapabilities("fixture",8,listOf("auto","groq","openrouter"),0,RenderCapabilities(!device,!device,device),projectLibrary=true)
    override suspend fun jobs() = listOf(direction)
    override suspend fun job(id: String) = direction
    override suspend fun submit(request: ProductionRequest, idempotencyKey: String) = direction
    override suspend fun cancel(id: String) = direction
    override suspend fun resume(id: String, idempotencyKey: String) = direction
    private var library=listOf(ProjectSummary(1,"A estação na chuva",jobId=ident),ProjectSummary(2,"Além do horizonte"),ProjectSummary(3,"O último sinal"))
    override suspend fun projects()=library
    override suspend fun project(id: Long) = ProjectDetail(id,library.first{it.id==id}.title,direction.result!!.get("production") as JsonObject)
    override suspend fun saveProject(jobId:String):SavedProject {
        require(jobId==ident)
        val current=library.firstOrNull{it.jobId==jobId}?:ProjectSummary(4,"A estação na chuva",jobId=jobId).also{library=listOf(it)+library}
        return SavedProject(current.id,current.title)
    }
    override suspend fun renameProject(id:Long,expectedTitle:String,title:String):SavedProject {
        require(library.first{it.id==id}.title==expectedTitle)
        library=library.map{if(it.id==id)it.copy(title=title) else it};return SavedProject(id,title)
    }
    override suspend fun removeProject(id:Long,expectedTitle:String){
        require(library.first{it.id==id}.let{it.title==expectedTitle&&it.jobId!=null});library=library.filterNot{it.id==id}
    }
    override suspend fun providers() = ProviderCatalog(0,listOf(ProviderState("groq",listOf("llama-3.3-70b-versatile"),true,true,listOf("llama-3.3-70b-versatile"),true,rpd=20,calls24h=5),ProviderState("openrouter",listOf("openrouter/free"),false,false,rpd=20),ProviderState("cerebras",listOf("gpt-oss-120b"),false,false,rpd=20)))
    override suspend fun configure(provider: String, config: ProviderConfig) = Unit
    override suspend fun remove(provider: String) = Unit
    override suspend fun renderFor(jobId: String): RenderTask? = if (device) null else RenderTask(ident,"cinema-720","completed",175,175,1,bytes=clip.length(),digest=clipDigest)
    override suspend fun submitRender(jobId: String) = checkNotNull(renderFor(jobId))
    override suspend fun cancelRender(id: String) = checkNotNull(renderFor(id))
    override suspend fun retryRender(id: String) = checkNotNull(renderFor(id))
    override suspend fun deviceRenderGrant(jobId: String) = DeviceRenderGrant("a".repeat(43),180)
    override suspend fun downloadRender(task: RenderTask, target: File) = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
        require(clip.isFile && clip.length()==task.bytes)
        val digest=java.security.MessageDigest.getInstance("SHA-256").digest(clip.readBytes()).joinToString(""){"%02x".format(it)}
        check(digest==task.digest)
        clip.copyTo(target,overwrite=true);Unit
    }
}
