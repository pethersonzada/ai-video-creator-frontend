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
                if (login.value) LoginScreen(null, onGoogle = {}) { _, _, _ -> }
                else NativeUi(api = api, account = Account("fixture", "demo", "demo@example.test", "Conta de demonstração"))
            }
        }
        capture("01-entrar", "Entrar")
        compose.runOnIdle { login.value = false }
        compose.onNodeWithText("Ideia do vídeo").assertIsDisplayed()
        capture("02-criar", "Criar vídeo")
        compose.onNodeWithText("Estúdio").performClick()
        compose.onNodeWithText("Etapa concluída").assertIsDisplayed()
        capture("03-estudio", "Estúdio")
        compose.onNodeWithText("Etapa concluída").performClick()
        compose.waitUntil(timeoutMillis = 5000) {
            compose.onAllNodes(hasText("MP4 finalizado")).fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Baixar e reproduzir MP4").performScrollTo().assertIsDisplayed()
        capture("07-producao", "Estúdio")
        for ((label, file) in listOf("Projetos" to "04-projetos", "Conta" to "05-conta")) {
            compose.onNodeWithText(label).performClick()
            capture(file, if (label == "Conta") "Minha conta" else label)
        }
        compose.onNodeWithText("Perfil").performClick()
        compose.onNodeWithText("Conta de demonstração").assertIsDisplayed()
        capture("06-perfil", "Perfil")
    }

    @Test fun deviceRenderingIsAvailableWithoutRemoteWorker() {
        compose.setContent {
            AtelierTheme {
                NativeUi(api = ScreenshotRepository(device = true), account = Account("fixture", "demo"))
            }
        }
        compose.onNodeWithText("Estúdio").performClick()
        compose.onNodeWithText("Etapa concluída").performClick()
        compose.waitUntil(timeoutMillis = 5000) {
            compose.onAllNodes(hasText("Produzir vídeo no aparelho")).fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Produzir vídeo no aparelho").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Abrir MP4 salvo no aparelho").performScrollTo().assertIsDisplayed()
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

/** Deterministic UI-only fixture. No production credentials or media are used. */
private class ScreenshotRepository(private val device: Boolean = false) : ProductionRepository, RenderRepository, DeviceRenderRepository {
    private val ident = "550e8400-e29b-41d4-a716-446655440000"
    private val direction = JobSnapshot(ident, "multi", status = "succeeded", stage = "episode",
        result = Json.decodeFromString<JsonObject>("""{"operation":"episode","production":{"title":"Demonstração de storyboard","scenes":[{"shots":[{"line":"Uma luz apareceu na estação."}]}]}}"""))
    override suspend fun capabilities() = ProductionCapabilities("fixture",8,listOf("auto","groq","openrouter"),0,RenderCapabilities(!device,!device,device))
    override suspend fun jobs() = listOf(direction)
    override suspend fun job(id: String) = direction
    override suspend fun submit(request: ProductionRequest, idempotencyKey: String) = direction
    override suspend fun cancel(id: String) = direction
    override suspend fun resume(id: String, idempotencyKey: String) = direction
    override suspend fun projects() = listOf(ProjectSummary(1,"Projeto de demonstração"))
    override suspend fun project(id: Long) = ProjectDetail(id,"Projeto de demonstração",JsonObject(emptyMap()))
    override suspend fun providers() = ProviderCatalog(0,emptyList())
    override suspend fun configure(provider: String, config: ProviderConfig) = Unit
    override suspend fun remove(provider: String) = Unit
    override suspend fun renderFor(jobId: String): RenderTask? = if (device) null else RenderTask(ident,"cinema-720","completed",175,175,1,bytes=1000L,digest="a".repeat(64))
    override suspend fun submitRender(jobId: String) = checkNotNull(renderFor(jobId))
    override suspend fun cancelRender(id: String) = checkNotNull(renderFor(id))
    override suspend fun retryRender(id: String) = checkNotNull(renderFor(id))
    override suspend fun deviceRenderGrant(jobId: String) = DeviceRenderGrant("a".repeat(43),180)
    override suspend fun downloadRender(task: RenderTask, target: File) { error("Screenshot fixture must not download media") }
}
