package com.petherson.avc.contracts
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

@Serializable data class Account(val accountId: String, val username: String,
    val email: String? = null, val displayName: String? = null, val admin: Boolean = false)
@Serializable data class AuthResult(val token: String, val username: String, val admin: Boolean = false) {
    override fun toString() = "AuthResult(redacted)"
}
@Serializable data class LoginRequest(val username: String, val password: String) {
    override fun toString() = "LoginRequest(redacted)"
}
@Serializable data class JobSnapshot(val id: String, val provider: String, val model: String? = null,
    val status: String, val errorCode: String? = null, val createdAt: String? = null,
    val updatedAt: String? = null, val result: JsonObject? = null, val stage: String? = null, val attempt: Int = 0,
    val title:String?=null,val directionContext:JsonObject?=null) {
    val terminal: Boolean get() = status in setOf("succeeded", "failed", "cancelled", "interrupted")
    override fun toString() = "JobSnapshot(status=" + status + ")"
}
@Serializable data class JobEvent(val id: Long, val jobId: String, val status: String,
    val stage: String? = null, val attempt: Int, val errorCode: String? = null, val occurredAt: String)
@Serializable data class JobEventPage(val events: List<JobEvent>, val nextCursor: Long)
@Serializable data class ProjectSummary(val id: Long, val title: String, val createdAt: String? = null,val jobId:String?=null)
@Serializable data class ProjectDetail(val id: Long, val title: String, val storyboard: JsonObject)
@Serializable data class ProductionCapabilities(val contract: String, val maxParts: Int,
    val targets: List<String>, val budgetUsd: Int, val taskRecovery: RenderCapabilities? = null,val projectLibrary:Boolean=false)
@Serializable data class RenderCapabilities(val voice: Boolean = false, val render: Boolean = false, val deviceRender: Boolean = false, val idempotencyLookup: Boolean = false, val renderPhases: Boolean = false)
@Serializable data class RenderTask(val id: String, val profile: String, val state: String,
    val frames: Int = 0, val total: Int = 0, val attempts: Int = 0, val error: String? = null,
    val bytes: Long? = null, val digest: String? = null,
    val phase: String? = null, val processedFrames: Int = 0, val plannedFrames: Int = 0,
    val validatedFrames: Int = 0, val elapsedSeconds: Long? = null) {
    // Counts are phase-local; never interpret them as overall completion.
    val frameFraction: Float? get() = if (phase=="rendering" && plannedFrames in 1..2700 &&
        processedFrames in 0..plannedFrames) processedFrames.toFloat()/plannedFrames else null
    val active: Boolean get() = state in setOf("queued", "running", "cancel_requested")
    val exportable: Boolean get() = state == "completed" && (bytes ?: 0) in 1L..134217728L &&
        digest?.matches(Regex("[0-9a-f]{64}")) == true
}
@Serializable data class RenderLookup(val task: RenderTask? = null)
@Serializable data class ProductionRequest(
    val operation: String, val category: String, val theme: String = "",
    val script: String = "", val brief: String = "", val parts: Int = 1,
    val target: String = "auto", val duration: Int = 60, val narrator: String = "pm_santa",
    val world: String = "auto", val genre: String = "suspense", val history: List<String> = emptyList(),
    val outline: JsonObject? = null, val episode: Int? = null, val board: JsonObject? = null,
    val scene: Int? = null
) {
    override fun toString() = "ProductionRequest(operation=" + operation + ")"
}
@Serializable data class ProviderConfig(val key: String = "", val models: List<String>,
    val enabled: Boolean = false, val free_attested: Boolean = false,
    val trial_until: String? = null, val rpm: Int = 5, val rpd: Int = 20) {
    override fun toString() = "ProviderConfig(redacted)"
}
@Serializable data class ProviderState(val id: String, val allowed_models: List<String> = emptyList(),
    val configured: Boolean = false, val enabled: Boolean = false, val models: List<String> = emptyList(),
    val free_attested: Boolean = false, val reason: String? = null, val rpm: Int? = null,
    val rpd: Int? = null, val calls24h: Int? = null, val blocked_until: String? = null, val trial_until: String? = null)
@Serializable data class ProviderCatalog(val budget_usd: Int, val providers: List<ProviderState>)
sealed interface SessionState {
    data object SignedOut : SessionState
    data object Checking : SessionState
    data class SignedIn(val account: Account) : SessionState
    data object Unavailable : SessionState
}
enum class ProcessingStage { SCRIPT, DIRECTION, VOICE, RENDER, EXPORT }
enum class ExecutionLocation { SERVER, DEVICE, UNAVAILABLE }
data class EngineCapabilities(val location: ExecutionLocation, val h264: Boolean, val aac: Boolean,
    val reason: String? = null)
interface SessionRepository {
    val state: Flow<SessionState>
    suspend fun login(username: String, password: String, remember: Boolean)
    suspend fun restore()
    suspend fun logout()
}
interface ProductionRepository {
    suspend fun capabilities(): ProductionCapabilities
    suspend fun submit(request: ProductionRequest, idempotencyKey: String = SubmissionKeys.newOutline()): JobSnapshot
    suspend fun jobs(): List<JobSnapshot>
    suspend fun job(id: String): JobSnapshot
    suspend fun cancel(id: String): JobSnapshot
    suspend fun resume(id: String, idempotencyKey: String): JobSnapshot
    suspend fun projects(): List<ProjectSummary>
    suspend fun project(id: Long): ProjectDetail
    suspend fun providers(): ProviderCatalog
    suspend fun configure(provider: String, config: ProviderConfig)
    suspend fun remove(provider: String)
}
@Serializable data class SavedProject(val id:Long,val title:String)
interface ProjectLibraryRepository {
    suspend fun saveProject(jobId:String):SavedProject
    suspend fun renameProject(id:Long,expectedTitle:String,title:String):SavedProject
    suspend fun removeProject(id:Long,expectedTitle:String)
}
interface ProviderTestRepository {
    suspend fun testProvider(provider: String, model: String, idempotencyKey: String): JobSnapshot
}
@Serializable data class DeviceRenderGrant(val ticket: String, val expiresIn: Int) {
    override fun toString() = "DeviceRenderGrant(redacted)"
}
interface DeviceRenderRepository {
    suspend fun deviceRenderGrant(jobId: String): DeviceRenderGrant
}
interface RenderRepository {
    suspend fun renderFor(jobId: String): RenderTask?
    suspend fun submitRender(jobId: String): RenderTask
    suspend fun cancelRender(id: String): RenderTask
    suspend fun retryRender(id: String): RenderTask
    suspend fun downloadRender(task: RenderTask, target: java.io.File)
}
interface MediaEngine {
    fun capabilities(): EngineCapabilities
}

/** Marker for offline demonstration repositories; no remote execution. */
interface LocalDemonstrationRepository { fun isExample(jobId:String):Boolean }
