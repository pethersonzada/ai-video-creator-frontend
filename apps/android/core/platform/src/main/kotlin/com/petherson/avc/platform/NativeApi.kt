package com.petherson.avc.platform
import com.petherson.avc.contracts.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.JsonPrimitive
import java.io.ByteArrayOutputStream
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import java.util.UUID

class ApiFailure(val status: Int) : Exception("HTTP " + status)
class NativeApi internal constructor(private val origin:String,private val tls:javax.net.ssl.SSLSocketFactory?,private val sessionToken: () -> String?, private val pending: PendingOperations? = null) : ProductionRepository, RenderRepository, ProviderTestRepository, DeviceRenderRepository, ProjectLibraryRepository {
    constructor(sessionToken:()->String?):this("https://137-131-243-114.sslip.io",null,sessionToken)
    constructor(sessionToken:()->String?, context:android.content.Context):this("https://137-131-243-114.sslip.io",null,sessionToken,PendingOperations(context))
    private var boundAccount: String? = null
    internal fun bindAccount(accountId:String):NativeApi {
        check(boundAccount==null)
        boundAccount=identifier(accountId)
        return this
    }
    private val journalMutex=Mutex()
    private val changes=MutableStateFlow(0L)
    val pendingChanges=changes.asStateFlow()
    private fun changed(){changes.update{it+1}}
    private fun trace(phase:String) { android.util.Log.w("Foreword-stage",phase) }
    private fun connection(path:String):HttpsURLConnection=(URL(origin+path).openConnection() as HttpsURLConnection).apply{tls?.let{sslSocketFactory=it}}
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true; explicitNulls = false }
    private fun identifier(id: String): String = UUID.fromString(id).toString()
    private fun provider(id: String): String {
        require(id in setOf("groq", "openrouter", "cerebras"))
        return id
    }
    private suspend fun request(path: String, body: String? = null, authenticated: Boolean = true, idempotencyKey: String? = null, eventsAfter: Long? = null, expectedToken: String? = null): String =
        withContext(Dispatchers.IO) {
            require(path.startsWith("/api/") && !path.contains("..") && !path.contains("?") && !path.contains("#"))
            val token = if (authenticated) requireNotNull(sessionToken()) { "Sessão necessária" } else null
            if(expectedToken!=null && token!=expectedToken)throw ApiFailure(401)
            val traceProduction = path=="/api/production/jobs" && body!=null
            val query = eventsAfter?.let {
                require(path == "/api/jobs/events" && it >= 0 && body == null && authenticated)
                "?after=$it"
            }.orEmpty()
            val c = connection(path+query)
            try {
                c.instanceFollowRedirects = false
                c.connectTimeout = 8000
                c.readTimeout = 15000
                c.useCaches = false
                c.requestMethod = if (body == null) "GET" else "POST"
                c.setRequestProperty("Accept", "application/json")
                if (token != null) c.setRequestProperty("Authorization", "Bearer " + token)
                if (idempotencyKey != null) c.setRequestProperty("Idempotency-Key", identifier(idempotencyKey))
                if (body != null) {
                    val bytes = body.toByteArray(Charsets.UTF_8)
                    require(bytes.size <= 512 * 1024)
                    c.doOutput = true
                    c.setRequestProperty("Content-Type", "application/json")
                    c.setFixedLengthStreamingMode(bytes.size)
                    if(traceProduction)trace("submit_started")
                    c.outputStream.use { it.write(bytes) }
                }
                val status = c.responseCode
                if(traceProduction)trace("submit_http_status="+status)
                // Never return an in-flight response belonging to a previous account.
                if (authenticated && token != sessionToken()) throw ApiFailure(401)
                if (status !in 200..299) throw ApiFailure(status)
                val response = c.inputStream.use { input ->
                    val out = ByteArrayOutputStream()
                    val buffer = ByteArray(8192)
                    while (true) {
                        val n = input.read(buffer)
                        if (n < 0) break
                        check(out.size() + n <= 2 * 1024 * 1024) { "Resposta excede limite" }
                        out.write(buffer, 0, n)
                    }
                    out.toString("UTF-8")
                }
                if (authenticated && token != sessionToken()) throw ApiFailure(401)
                if(traceProduction)trace("submit_body_received")
                response
            } finally { c.disconnect() }
        }
    suspend fun login(username: String, password: String): AuthResult =
        json.decodeFromString(request("/api/auth/login", json.encodeToString(LoginRequest(username, password)), false))
    suspend fun register(email:String,name:String,password:String,invite:String):AuthResult=json.decodeFromString(request("/api/auth/register",buildJsonObject{put("username",email);put("display_name",name);put("password",password);put("invite",invite)}.toString(),false))
    suspend fun invite():String=(json.decodeFromString<JsonObject>(request("/api/auth/invite","{}"))["invite"] as JsonPrimitive).content
    suspend fun googleEnabled(): Boolean {
        val result=json.decodeFromString<JsonObject>(request("/api/auth/google/status",authenticated=false))
        return (result["enabled"] as? JsonPrimitive)?.content=="true"
    }
    suspend fun googleStart(browser: String): JsonObject = json.decodeFromString(
        request("/api/auth/google/start",buildJsonObject { put("browser",browser) }.toString(),false))
    suspend fun googleLink(browser:String,password:String): JsonObject = json.decodeFromString(
        request("/api/auth/google/link",buildJsonObject { put("browser",browser);put("password",password) }.toString()))
    suspend fun googleProfile(): JsonObject = json.decodeFromString(request("/api/auth/google/profile"))
    suspend fun googleFinish(browser:String,state:String,code:String): JsonObject = json.decodeFromString(
        request("/api/auth/google/finish",buildJsonObject { put("browser",browser);put("state",state);put("code",code) }.toString(),false))
    suspend fun account(): Account = json.decodeFromString(request("/api/auth/status"))
    suspend fun logout() { request("/api/auth/logout", "{}") }
    override suspend fun capabilities(): ProductionCapabilities =
        json.decodeFromString(request("/api/production/capabilities"))
    private suspend fun postProduction(body:String,key:String,token:String?=null):JobSnapshot {
        val raw=request("/api/production/jobs",body,idempotencyKey=key,expectedToken=token)
        val result=json.decodeFromString<JobSnapshot>(raw)
        identifier(result.id)
        if(token!=null && token!=sessionToken())throw ApiFailure(401)
        trace("submit_decoded_id_valid")
        return result
    }
    private suspend fun lookup(key:String,token:String):JobSnapshot? {
        try {
            val value=json.decodeFromString<JobSnapshot>(request("/api/jobs/by-idempotency/"+identifier(key),expectedToken=token))
            identifier(value.id)
            if(token!=sessionToken())throw ApiFailure(401)
            return value
        } catch(e:ApiFailure) {
            if(e.status==404){
                // Older backends also return 404 for an unknown route. Never turn that into permission to POST.
                val caps=json.decodeFromString<ProductionCapabilities>(request("/api/production/capabilities",expectedToken=token))
                if(caps.taskRecovery?.idempotencyLookup!=true)throw RecoveryUnavailable()
                return null
            }
            throw e
        }
    }
    private fun scopedAccount(token:String):String {
        if(token!=sessionToken())throw ApiFailure(401)
        return requireNotNull(boundAccount) { "Account-scoped production API required" }
    }
    private suspend fun rememberConfirmation(account:String,key:String,value:JobSnapshot,token:String):JobSnapshot {
        if(token!=sessionToken())throw ApiFailure(401)
        withContext(Dispatchers.IO){pending?.confirmed(account,key,value.id)}
        changed()
        if(token!=sessionToken())throw ApiFailure(401)
        return value
    }
    override suspend fun submit(request: ProductionRequest, idempotencyKey: String): JobSnapshot {
        val body=json.encodeToString(request)
        val store=pending ?: return postProduction(body,idempotencyKey)
        val token=requireNotNull(sessionToken())
        val account=scopedAccount(token)
        return journalMutex.withLock {
            val (record,existing)=withContext(Dispatchers.IO){store.reserve(account,request.operation,idempotencyKey,body)}
            changed()
            if(existing){
                val found=lookup(record.key,token) ?: throw PendingConfirmation()
                rememberConfirmation(account,record.key,found,token)
            }else{
                try {
                    rememberConfirmation(account,record.key,postProduction(record.body,record.key,token),token)
                }catch(e:CancellationException){throw e}
                catch(e:Exception){
                    trace("submit_confirmation_uncertain "+e.javaClass.simpleName)
                    // Only GET here. Never automatically submit a second POST.
                    val found=try{lookup(record.key,token)}catch(cancel:CancellationException){throw cancel}catch(_:Exception){null}
                    if(found!=null)rememberConfirmation(account,record.key,found,token) else throw PendingConfirmation()
                }
            }
        }
    }
    suspend fun pendingOperations():List<PendingOperationInfo> {
        val store=pending ?: return emptyList()
        val token=requireNotNull(sessionToken())
        val account=scopedAccount(token)
        val records=withContext(Dispatchers.IO){store.list(account)}
        if(token!=sessionToken())throw ApiFailure(401)
        return records
    }
    suspend fun recoverPending(key:String):JobSnapshot? {
        val store=pending ?: return null
        val token=requireNotNull(sessionToken())
        val account=scopedAccount(token)
        return journalMutex.withLock {
            val record=withContext(Dispatchers.IO){store.list(account).find{it.key==identifier(key)}} ?: return@withLock null
            val found=lookup(record.key,token) ?: return@withLock null
            if(record.unreadable){
                if(token!=sessionToken())throw ApiFailure(401)
                // A verified server job is the only safe reason to clear an unreadable slot.
                withContext(Dispatchers.IO){store.removeRecoveredUnreadable(account,record.key)}
                changed()
                if(token!=sessionToken())throw ApiFailure(401)
                found
            }else rememberConfirmation(account,record.key,found,token)
        }
    }
    /** Explicit user action only; reuse the exact encrypted request and original key. */
    suspend fun retryPending(key:String):JobSnapshot {
        val store=requireNotNull(pending)
        val token=requireNotNull(sessionToken())
        val account=scopedAccount(token)
        return journalMutex.withLock {
            val record=requireNotNull(withContext(Dispatchers.IO){store.get(account,key)})
            val existing=lookup(record.key,token)
            if(existing!=null)return@withLock rememberConfirmation(account,record.key,existing,token)
            check(!record.archived)
            val original=json.decodeFromString<ProductionRequest>(record.body)
            val caps=json.decodeFromString<ProductionCapabilities>(request("/api/production/capabilities",expectedToken=token))
            if(caps.taskRecovery?.idempotencyLookup!=true)throw RecoveryUnavailable()
            check(caps.budgetUsd==0 && original.target in caps.targets && original.parts<=caps.maxParts)
            try{rememberConfirmation(account,record.key,postProduction(record.body,record.key,token),token)}
            catch(e:CancellationException){throw e}
            catch(e:Exception){throw PendingConfirmation()}
        }
    }
    suspend fun archivePending(key:String){
        val store=requireNotNull(pending)
        val token=requireNotNull(sessionToken())
        val account=scopedAccount(token)
        journalMutex.withLock {
            if(token!=sessionToken())throw ApiFailure(401)
            withContext(Dispatchers.IO){store.archive(account,key)}
            changed()
        }
    }
    suspend fun acknowledgePending(jobId:String){
        val store=pending ?: return
        val token=requireNotNull(sessionToken())
        val account=scopedAccount(token)
        withContext(Dispatchers.IO){store.acknowledge(account,jobId)}
        changed()
    }
    override suspend fun jobs(): List<JobSnapshot> = json.decodeFromString(request("/api/jobs"))
    suspend fun events(after: Long): JobEventPage = json.decodeFromString(request("/api/jobs/events", eventsAfter = after))
    override suspend fun job(id: String): JobSnapshot = json.decodeFromString(request("/api/jobs/" + identifier(id)))
    override suspend fun cancel(id: String): JobSnapshot =
        json.decodeFromString(request("/api/jobs/" + identifier(id) + "/cancel", "{}"))
    override suspend fun resume(id: String, idempotencyKey: String): JobSnapshot =
        json.decodeFromString(request("/api/jobs/" + identifier(id) + "/resume", "{}", idempotencyKey = idempotencyKey))
    override suspend fun regenerate(id:String):JobSnapshot =
        json.decodeFromString(request("/api/jobs/" + identifier(id) + "/regenerate", "{}"))
    override suspend fun deviceRenderGrant(jobId: String): DeviceRenderGrant =
        json.decodeFromString(request("/api/jobs/" + identifier(jobId) + "/device-render", "{}"))
    override suspend fun renderFor(jobId: String): RenderTask? =
        json.decodeFromString<RenderLookup>(request("/api/jobs/" + identifier(jobId) + "/render")).task
    override suspend fun submitRender(jobId: String): RenderTask =
        json.decodeFromString(request("/api/jobs/" + identifier(jobId) + "/render", "{}"))
    override suspend fun cancelRender(id: String): RenderTask =
        json.decodeFromString(request("/api/renders/" + identifier(id) + "/cancel", "{}"))
    override suspend fun retryRender(id: String): RenderTask =
        json.decodeFromString(request("/api/renders/" + identifier(id) + "/retry", "{}"))
    override suspend fun downloadRender(task: RenderTask, target: java.io.File) =
        withContext(Dispatchers.IO) {
            require(task.exportable)
            val token = requireNotNull(sessionToken())
            val expected = requireNotNull(task.bytes)
            val hash = java.security.MessageDigest.getInstance("SHA-256")
            val c = connection("/api/renders/" + identifier(task.id) + "/media")
            try {
                c.instanceFollowRedirects = false
                c.connectTimeout = 8000
                c.readTimeout = 30000
                c.useCaches = false
                c.setRequestProperty("Accept", "video/mp4")
                c.setRequestProperty("Authorization", "Bearer " + token)
                if (c.responseCode != 200) throw ApiFailure(c.responseCode)
                check(c.contentType?.substringBefore(';') == "video/mp4")
                check(c.contentLengthLong == expected)
                var total = 0L
                c.inputStream.use { input ->
                    target.outputStream().use { output ->
                        val buffer = ByteArray(65536)
                        while (true) {
                            kotlinx.coroutines.currentCoroutineContext().ensureActive()
                            if (token != sessionToken()) throw ApiFailure(401)
                            val n = input.read(buffer)
                            if (n < 0) break
                            total += n
                            check(total <= expected)
                            hash.update(buffer, 0, n)
                            output.write(buffer, 0, n)
                        }
                    }
                }
                if (token != sessionToken()) throw ApiFailure(401)
                check(total == expected && hash.digest().joinToString("") { "%02x".format(it) } == task.digest)
            } catch (e: Exception) {
                target.delete()
                throw e
            } finally { c.disconnect() }
            Unit
        }
    override suspend fun projects(): List<ProjectSummary> = json.decodeFromString(request("/api/projects"))
    override suspend fun project(id: Long): ProjectDetail {
        require(id > 0)
        return json.decodeFromString(request("/api/projects/" + id))
    }
    override suspend fun saveProject(jobId:String):SavedProject = json.decodeFromString(request("/api/jobs/"+identifier(jobId)+"/project","{}"))
    override suspend fun renameProject(id:Long,expectedTitle:String,title:String):SavedProject {
        require(id>0&&title.trim().length in 1..160&&expectedTitle.length in 1..160)
        return json.decodeFromString(request("/api/projects/$id/rename",buildJsonObject{put("expectedTitle",expectedTitle);put("title",title.trim())}.toString()))
    }
    override suspend fun removeProject(id:Long,expectedTitle:String) {
        require(id>0&&expectedTitle.length in 1..160)
        request("/api/projects/$id/remove",buildJsonObject{put("expectedTitle",expectedTitle)}.toString())
    }
    override suspend fun testProvider(provider: String, model: String, idempotencyKey: String): JobSnapshot =
        json.decodeFromString(request("/api/jobs", buildJsonObject {
            put("provider", "multi")
            put("mode", "test")
            put("target", provider(provider))
            put("model", model)
        }.toString(), idempotencyKey = idempotencyKey))
    override suspend fun providers(): ProviderCatalog = json.decodeFromString(request("/api/ai/providers"))
    override suspend fun configure(provider: String, config: ProviderConfig) {
        request("/api/ai/providers/" + provider(provider), json.encodeToString(config))
    }
    override suspend fun remove(provider: String) {
        request("/api/ai/providers/" + provider(provider) + "/remove", "{}")
    }
}
