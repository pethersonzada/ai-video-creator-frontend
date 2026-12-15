package com.petherson.avc

import android.app.Application
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewmodel.compose.viewModel
import com.petherson.avc.contracts.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.json.*
import java.io.File
import java.security.MessageDigest
import java.time.Instant
import java.util.UUID

/** Local, deterministic demonstration only. No HTTP client, accounts, tokens, or provider calls. */
internal class DemoWorkspace(application:Application):AndroidViewModel(application){
    val repository=DemoRepository(application)
}
@Composable internal fun AutonomousDemo(){
    val workspace:DemoWorkspace=viewModel()
    val app=LocalContext.current.applicationContext
    val poster=remember(app){app.assets.open("demo/sample-cover.jpg").use{android.graphics.BitmapFactory.decodeStream(it)?.asImageBitmap()}}
    NativeUi(api=workspace.repository,account=Account("local-demo","demo",displayName="Demonstração local"),demonstration=true,demoPoster=poster,demoExampleId=workspace.repository.exampleId)
}
internal class DemoRepository(private val app:Application):ProductionRepository,RenderRepository,ProjectLibraryRepository,LocalDemonstrationRepository{
    private val sampleId="550e8400-e29b-41d4-a716-446655440000"
    val exampleId get()=sampleId
    override fun isExample(jobId:String)=jobId==sampleId
    private val sampleDigest="bb14baf547fbee6a3fec348a02e275717354cc04a1c24e36f669764a1ffcc422"
    private val sampleBytes=6233860L
    private val prefs=app.getSharedPreferences("autonomous_demo_v1",0)
    private val json=Json{ignoreUnknownKeys=true}
    private val sampleBoard=app.assets.open("demo/board.json").bufferedReader().use{json.parseToJsonElement(it.readText()).jsonObject}
    private val sample=JobSnapshot(sampleId,"local-demo",status="succeeded",stage="episode",title="Exemplo · Sinal no farol",
        createdAt="2025-01-01T00:00:00Z",result=buildJsonObject{put("operation","episode");put("production",sampleBoard)})
    private var items=runCatching{json.decodeFromString<List<JobSnapshot>>(prefs.getString("jobs","[]")!!)}.getOrDefault(emptyList()).filter{it.id!=sampleId}
    private var library=runCatching{json.decodeFromString<List<ProjectSummary>>(prefs.getString("library","")!!)}.getOrDefault(listOf(ProjectSummary(1,sample.title!!,jobId=sampleId)))
    private var keys=runCatching{json.decodeFromString<Map<String,String>>(prefs.getString("keys","{}")!!)}.getOrDefault(emptyMap())
    private fun save(){
        check(prefs.edit().putString("jobs",json.encodeToString(items)).putString("library",json.encodeToString(library)).putString("keys",json.encodeToString(keys)).commit())
    }
    override suspend fun capabilities()=ProductionCapabilities("local-demo",8,listOf("auto"),0,RenderCapabilities(),projectLibrary=true)
    override suspend fun jobs()=items+sample
    override suspend fun job(id:String)=jobs().first{it.id==id}
    private fun context(r:ProductionRequest)=buildJsonObject{
        put("category",r.category);put("theme",r.theme);put("duration",r.duration);put("parts",r.parts);put("target",r.target)
        r.outline?.let{put("outline",it)};r.episode?.let{put("episode",it)}
    }
    override suspend fun submit(request:ProductionRequest,idempotencyKey:String):JobSnapshot{
        keys[idempotencyKey]?.let{id->items.firstOrNull{it.id==id}?.let{return it}}
        require(request.target=="auto")
        require(items.size<64){"Local demonstration capacity"}
        val id=UUID.randomUUID().toString()
        val title="Simulação · "+request.theme.take(90)
        val production=when(request.operation){
            "outline"->buildJsonObject{
                put("title",title);put("narratorVoice","pm_santa");put("world","city");put("genre",request.genre)
                put("episodes",buildJsonArray{repeat(request.parts.coerceIn(1,8)){i->add(buildJsonObject{
                    put("title","Parte ${i+1}");put("script","A história começa: ${request.theme.trim()}. A personagem observa o ambiente e identifica o desafio. Ela decide agir e encontra uma nova pista.")
                })}})
            }
            "episode"->{
                val outline=requireNotNull(request.outline)
                val ep=outline.getValue("episodes").jsonArray[requireNotNull(request.episode)].jsonObject
                val script=ep.getValue("script").jsonPrimitive.content
                val lines=script.split(Regex("(?<=[.!?])\\s+")).map{it.trim()}.filter{it.isNotEmpty()}.ifEmpty{listOf(script)}
                buildJsonObject{
                    put("title",title)
                    put("scenes",buildJsonArray{lines.chunked(2).forEachIndexed{i,group->add(buildJsonObject{
                        put("label","Cena simulada ${i+1}");put("shots",buildJsonArray{group.forEachIndexed{j,line->add(buildJsonObject{put("line",line);put("camera",buildJsonObject{put("format",if(j==0)"wide" else "medium");put("subject","personagem");put("side",0.0)});put("framingSource","suggested-demo")})}})
                    })}})
                }
            }
            "scene"->{
                val board=requireNotNull(request.board)
                val idx=requireNotNull(request.scene)
                val scenes=board.getValue("scenes").jsonArray
                require(idx in scenes.indices)
                JsonObject(board+("scenes" to JsonArray(scenes.mapIndexed{i,scene->
                    if(i!=idx)scene else JsonObject(scene.jsonObject+("label" to JsonPrimitive("Direção simulada · "+request.brief.ifBlank{"Nova versão"}.take(140))))
                })))
            }
            else->error("Unsupported demonstration operation")
        }
        val now=Instant.now().toString()
        val item=JobSnapshot(id,"local-demo",status="succeeded",stage=request.operation,title=title,createdAt=now,updatedAt=now,
            directionContext=if(request.operation=="outline")null else context(request),
            result=buildJsonObject{put("operation",request.operation);put("production",production);put("request_context",context(request))})
        items=listOf(item)+items
        keys=keys+(idempotencyKey to id)
        save()
        return item
    }
    override suspend fun cancel(id:String)=job(id)
    override suspend fun resume(id:String,idempotencyKey:String)=job(id)
    override suspend fun projects()=library
    override suspend fun project(id:Long):ProjectDetail{
        val p=library.first{it.id==id}
        return ProjectDetail(p.id,p.title,job(requireNotNull(p.jobId)).result!!.getValue("production").jsonObject)
    }
    override suspend fun saveProject(jobId:String):SavedProject{
        val item=job(jobId)
        val p=library.firstOrNull{it.jobId==jobId}?:ProjectSummary((library.maxOfOrNull{it.id}?:0)+1,item.title?:"Projeto local",jobId=jobId).also{library=listOf(it)+library;save()}
        return SavedProject(p.id,p.title)
    }
    override suspend fun renameProject(id:Long,expectedTitle:String,title:String):SavedProject{
        require(library.first{it.id==id}.title==expectedTitle);library=library.map{if(it.id==id)it.copy(title=title)else it};save();return SavedProject(id,title)
    }
    override suspend fun removeProject(id:Long,expectedTitle:String){require(library.first{it.id==id}.title==expectedTitle);library=library.filterNot{it.id==id};save()}
    override suspend fun providers()=ProviderCatalog(0,listOf("groq","openrouter","cerebras").map{ProviderState(it,reason="Indisponível na demonstração local",calls24h=0)})
    override suspend fun configure(provider:String,config:ProviderConfig):Unit=error("No provider connection in demo")
    override suspend fun remove(provider:String):Unit=error("No provider connection in demo")
    override suspend fun renderFor(jobId:String):RenderTask?=if(jobId==sampleId)RenderTask(sampleId,"cinema-720","completed",1048,1048,1,bytes=sampleBytes,digest=sampleDigest,validatedFrames=1048)else null
    override suspend fun submitRender(jobId:String):RenderTask=error("Real rendering is unavailable in demo")
    override suspend fun cancelRender(id:String):RenderTask=error("No running render in demo")
    override suspend fun retryRender(id:String):RenderTask=error("Real rendering is unavailable in demo")
    override suspend fun downloadRender(task:RenderTask,target:File)=withContext(Dispatchers.IO){
        require(task.id==sampleId&&task.digest==sampleDigest&&task.bytes==sampleBytes)
        try{
            app.assets.open("demo/sample.mp4").use{input->target.outputStream().use{input.copyTo(it)}}
            require(target.length()==sampleBytes)
            val hash=MessageDigest.getInstance("SHA-256")
            target.inputStream().use{input->val buf=ByteArray(65536);while(true){val n=input.read(buf);if(n<0)break;hash.update(buf,0,n)}}
            require(hash.digest().joinToString(""){"%02x".format(it)}==sampleDigest)
        }catch(e:Throwable){target.delete();throw e}
        Unit
    }
}
