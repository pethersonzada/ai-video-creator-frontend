package com.petherson.avc

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.filled.Info
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.Image
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.draw.clip
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.petherson.avc.contracts.*
import com.petherson.avc.platform.ApiFailure
import com.petherson.avc.platform.NativeApi
import com.petherson.avc.platform.PendingConfirmation
import com.petherson.avc.platform.PendingJournalFull
import com.petherson.avc.platform.PendingJournalUnreadable
import com.petherson.avc.platform.RecoveryUnavailable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive

private fun JsonObject.string(name: String) = (this[name] as? JsonPrimitive)?.content.orEmpty()
private fun statusLabel(status: String) = when(status) {
    "queued" -> "Na fila"
    "running" -> "Em andamento"
    "cancel_requested" -> "Cancelamento solicitado"
    "succeeded" -> "Etapa concluída"
    "failed" -> "Falhou"
    "cancelled" -> "Cancelada"
    "interrupted" -> "Interrompida"
    else -> "Estado ainda não reconhecido"
}
private fun safeError(e: Exception) = when(e) {
    is PendingConfirmation -> "Envio sem confirmação. Consulte a operação salva antes de reenviar."
    is PendingJournalFull -> "Limite de operações pendentes. Consulte ou arquive uma operação."
    is PendingJournalUnreadable -> "Registro local ilegível. Reconcilie as operações antes de gerar novamente."
    is RecoveryUnavailable -> "Consulta segura indisponível neste servidor. Nenhum reenvio realizado."
    else -> when((e as? ApiFailure)?.status) {
    401,403 -> "Sessão expirada ou acesso recusado. Entre novamente."
    409 -> "O estado mudou no servidor. Atualize a lista."
    422 -> "Configuração recusada pelo servidor. Confira os dados selecionados."
    429 -> "Limite de uso atingido. Confira a política gratuita do provedor."
    else -> "Não foi possível confirmar a operação. Verifique a conexão antes de tentar novamente."
    }
}
@Composable private fun libraryApi(api:ProductionRepository):ProjectLibraryRepository? {
    val library=api as? ProjectLibraryRepository ?: return null
    var available by remember(api){mutableStateOf(false)}
    LaunchedEffect(api){
        try{available=api.capabilities().projectLibrary}
        catch(e:CancellationException){throw e}
        catch(_:Exception){available=false}
    }
    return library.takeIf{available}
}
@Composable
internal fun ProjectList(api: ProductionRepository,onOpenJob:((String)->Unit)?=null) {
    var selected by rememberSaveable { mutableStateOf<Long?>(null) }
    var selectedJob by rememberSaveable{mutableStateOf<String?>(null)}
    val library=libraryApi(api)
    val id=selected
    if(id==null) {
        RemoteList(emptyMessage="Nenhum projeto salvo.",title="Biblioteca",load=api::projects) { project,refresh ->
            key(project.id){ProjectTile(project,onOpen={selected=project.id;selectedJob=project.jobId},onOpenJob=onOpenJob,library=library,refresh=refresh)}
        }
    } else {
        TertiaryButton(onClick={selected=null;selectedJob=null}) { Text("Voltar aos projetos") }
        key(id) { RemoteList(emptyMessage="Projeto indisponível.",load={listOf(api.project(id))}) { project,_ ->
            Text(project.title,style=MaterialTheme.typography.titleLarge)
            val board=project.storyboard
            val scenes=board["scenes"] as? JsonArray
            StudioTimeline("episode")
            scenes?.forEachIndexed { i,scene ->
                val value=scene as? JsonObject
                Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(12.dp)) {
                    Text((i+1).toString().padStart(2,'0'),style=MaterialTheme.typography.titleLarge,color=MaterialTheme.colorScheme.primary)
                    Column(Modifier.weight(1f)) {
                        Text("Cena "+(i+1),style=MaterialTheme.typography.titleMedium)
                        value?.let { v ->
                            val title=v.string("title").ifBlank{v.string("description")}
                            val label=v.string("label").ifBlank{title}
                            if(label.isNotBlank())Text(label.take(500))
                            val shots=v["shots"] as? JsonArray
                            shots?.forEach { shot -> (shot as? JsonObject)?.string("line")?.takeIf{it.isNotBlank()}?.let{Text(it)} }
                            if(shots.isNullOrEmpty()){
                                (v["lines"] as? JsonArray)?.forEach{line->(line as? JsonPrimitive)?.content?.let{Text(it)}}
                                if(v["lines"]==null)v.string("narration").takeIf{it.isNotBlank()}?.let{Text(it)}
                            }
                        }
                    }
                }
            }
            val matching=selectedJob
            if(matching!=null&&onOpenJob!=null)SecondaryButton(onClick={onOpenJob(matching)},modifier=Modifier.fillMaxWidth()){Text("Abrir produção")}
            else Text("Este storyboard não tem uma produção correspondente no Estúdio.",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
        } }
    }
}

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
internal fun JobList(api: ProductionRepository, requestedJob: String? = null, onRequestConsumed: () -> Unit = {},onOpen:((String)->Unit)?=null,onBack:(()->Unit)?=null) {
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    val media=LocalStudioMedia.current
    val latestOpen by rememberUpdatedState(onOpen)
    fun open(id:String){if(latestOpen!=null)latestOpen?.invoke(id) else selected=id}
    LaunchedEffect(requestedJob) { if(requestedJob!=null)onRequestConsumed() }
    val id=requestedJob ?: selected
    if(id==null) {
        var featured by remember{mutableStateOf<JobSnapshot?>(null)}
        RemoteList(emptyMessage="Nenhuma tarefa de produção.",title="Continue produzindo",load={api.jobs().sortedWith(compareBy<JobSnapshot>{it.terminal}.thenByDescending{it.updatedAt?:it.createdAt.orEmpty()}).also{featured=it.firstOrNull()}}, follow={ jobs -> jobs.any { !it.terminal } }) { job,_ ->
            val name=job.title?.takeIf{it.isNotBlank()}?:(job.result?.get("production") as? JsonObject)?.string("title").orEmpty()
            if(job==featured) {
                val cached=media?.get(job.id)
                ProductionCover(name.ifBlank{stageLabel(job.stage)?:"Produção"},if(cached!=null)"Vídeo disponível" else statusLabel(job.status)+" · "+(stageLabel(job.stage)?:"Etapa"),if(cached!=null)"render" else job.stage,onClick={open(job.id)},poster=cached?.frame,actionLabel=if(cached!=null)"Reproduzir vídeo" else "Continuar produção")
            } else StudioRow(name.ifBlank{stageLabel(job.stage)?:"Produção"},statusLabel(job.status),onClick={open(job.id)})
        }
    } else {
        val library=libraryApi(api)
        if(onBack==null)TertiaryButton(onClick={selected=null}) { Text("Voltar às tarefas") }
        key(id) { RemoteList(emptyMessage="Tarefa indisponível.",load={android.util.Log.w("Foreword-stage","stage_query_started");listOf(api.job(id))}, follow={ jobs -> jobs.any { !it.terminal } },toolbar=false) { job,refresh ->
            LaunchedEffect(job.id,job.status){
                android.util.Log.w("Foreword-stage","stage_presented status="+if(job.status in setOf("queued","running","succeeded","failed","cancelled","interrupted","cancel_requested"))job.status else "unknown")
                if(api is NativeApi)try{api.acknowledgePending(job.id)}
                    catch(e:CancellationException){throw e}
                    catch(_:Exception){android.util.Log.w("Foreword-stage","journal_ack_failed")}
            }
            val scope=rememberCoroutineScope()
            var confirm by remember { mutableStateOf(false) }
            var busy by remember { mutableStateOf(false) }
            var message by remember { mutableStateOf<String?>(null) }
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(4.dp)){
                Text(job.title?.takeIf{it.isNotBlank()}?:(job.result?.get("production") as? JsonObject)?.string("title")?.takeIf{it.isNotBlank()}?:statusLabel(job.status),Modifier.weight(1f),style=MaterialTheme.typography.titleLarge)
                IconButton(onClick=refresh,enabled=!busy){Icon(Icons.Default.Refresh,"Atualizar etapa")}
            }
            val available=media?.get(job.id)!=null
            val complete=job.status=="succeeded"
            val resumable=SubmissionKeys.canResume(job.status,job.errorCode,job.attempt)
            var canRegenerate by remember(api,job.id,job.status){mutableStateOf(false)}
            LaunchedEffect(api,job.id,job.status){
                if(SubmissionKeys.canRegenerate(job.status,job.stage)){
                    try{canRegenerate=api.capabilities().taskRecovery?.regenerate==true}
                    catch(e:CancellationException){throw e}
                    catch(_:Exception){canRegenerate=false}
                }
            }
            val label=when { available->"Vídeo disponível";complete&&job.stage=="outline"->"Roteiro pronto para revisão";complete&&job.stage in setOf("episode","scene")->"Storyboard pronto";else->statusLabel(job.status) }
            Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(6.dp)) {
                Icon(if(job.errorCode!=null)Icons.Default.Warning else if(complete)Icons.Default.CheckCircle else Icons.Default.Info,null,modifier=Modifier.size(16.dp),tint=if(job.errorCode!=null)MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
                Text(label,style=MaterialTheme.typography.labelLarge,color=if(job.errorCode!=null)MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
            }
            StudioTimeline(if(available)"render" else job.stage)
            if(!job.terminal) LinearProgressIndicator(Modifier.fillMaxWidth())
            job.errorCode?.let{code->
                Text(when(code){
                    "auth_failed"->"A credencial do provedor foi recusada. Revise em Conta > Provedores de IA."
                    "rate_limit","local_quota"->"O limite de uso do provedor foi atingido. Aguarde a renovação da cota."
                    "billing_blocked","price_not_zero"->"A operação foi bloqueada para evitar cobrança."
                    "selected_model_unavailable","provider_disabled"->"Nenhum modelo gratuito habilitado para esta etapa."
                    "production_contract_invalid","invalid_storyboard","invalid_provider_response","invalid_json","incomplete_output"->"A IA não conseguiu concluir esta etapa no formato esperado. Seu roteiro foi preservado."
                    "circuit_open"->"O serviço de IA foi pausado após falhas consecutivas."
                    "model_unavailable","structured_output_unavailable"->"O modelo selecionado não está disponível para esta etapa."
                    "restart"->"O servidor reiniciou durante a produção."
                    "provider_timeout","upstream_deadline","network","job_deadline"->"O serviço de IA não respondeu a tempo. Tente novamente nesta etapa."
                    "queue_deadline"->"A tarefa aguardou tempo demais na fila. Tente novamente nesta etapa."
                    else->"Não foi possível concluir esta etapa."
                },color=MaterialTheme.colorScheme.error)
            }
            if(job.status in setOf("queued","running")) {
                DestructiveButton(onClick={confirm=true},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text("Cancelar tarefa")}
            }
            if(confirm) AlertDialog(onDismissRequest={confirm=false},title={Text("Cancelar produção?")},
                text={Text("O cancelamento será solicitado ao servidor. Sair desta tela não cancela a tarefa.")},
                confirmButton={TertiaryButton(onClick={
                    confirm=false;busy=true
                    scope.launch {
                        try { api.cancel(job.id);refresh() }
                        catch(e:CancellationException){throw e}
                        catch(e:Exception){message=safeError(e)}
                        finally{busy=false}
                    }
                }){Text("Cancelar tarefa")}},
                dismissButton={TertiaryButton(onClick={confirm=false}){Text("Manter")}})
            if (resumable&&!canRegenerate) {
                SecondaryButton(enabled = !busy, modifier = Modifier.fillMaxWidth(), onClick = {
                    busy = true
                    message = null
                    scope.launch {
                        try {
                            api.resume(job.id, com.petherson.avc.contracts.SubmissionKeys.resume(job.id))
                            refresh()
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: Exception) {
                            message = safeError(e)
                        } finally {
                            busy = false
                        }
                    }
                }) { Text("Retomar tarefa") }
            }
            if(canRegenerate){
                PrimaryButton(enabled=!busy,modifier=Modifier.fillMaxWidth(),onClick={
                    busy=true;message=null
                    scope.launch{
                        try{val next=api.regenerate(job.id);open(next.id)}
                        catch(e:CancellationException){throw e}
                        catch(e:Exception){message=safeError(e)}
                        finally{busy=false}
                    }
                }){Text("Gerar esta etapa novamente")}
            }
            if(job.status in setOf("failed","interrupted","cancelled")) {
                Text(if(resumable||canRegenerate)"Continue esta etapa sem editar o roteiro. As etapas anteriores estão salvas." else "As etapas anteriores continuam salvas no Estúdio.",style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                if(onBack!=null)SecondaryButton(onClick=onBack,modifier=Modifier.fillMaxWidth()){Text("Voltar ao Estúdio")}
            }
            val result = job.result
            if (result?.string("mode") == "test") {
                Text("Teste de modelo", style = MaterialTheme.typography.titleMedium)
                (result["results"] as? JsonArray)?.forEach { item ->
                    val entry = item as? JsonObject
                    if (entry != null) {
                        val valid = entry.string("valid") == "true"
                        Text(entry.string("model"))
                        Text(if (valid) "Resposta válida recebida do provedor."
                            else "Teste falhou: " + entry.string("error").take(80),
                            color = if (valid) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.error)
                    }
                }
            }
            val production = result?.get("production") as? JsonObject
            val reviewRequester=remember{BringIntoViewRequester()}
            val hasScenes=(production?.get("scenes") as? JsonArray)?.isNotEmpty()==true
            if (job.status == "succeeded" && (job.stage == "episode" || job.stage=="scene"&&job.directionContext!=null) && api is RenderRepository) {
                RenderPanel(api, api, job.id,onReview=if(hasScenes){{scope.launch{reviewRequester.bringIntoView()}}}else null)
                HorizontalDivider()
            }
            if(production!=null) {
                val episodes=production["episodes"] as? JsonArray
                episodes?.forEachIndexed { i,item ->
                    val ep=item as? JsonObject
                    if(ep!=null) {
                        Surface(color=MaterialTheme.colorScheme.surfaceContainerLow,shape=MaterialTheme.shapes.medium,modifier=Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                                Text("Episódio "+(i+1)+" · "+ep.string("title"),style=MaterialTheme.typography.titleMedium)
                                val original=ep.string("script")
                                var edited by rememberSaveable(job.id,i){mutableStateOf(original)}
                                var editing by rememberSaveable(job.id,i){mutableStateOf(false)}
                                val focus=LocalFocusManager.current
                                val keyboard=LocalSoftwareKeyboardController.current
                                fun finishEditing(restore:Boolean){
                                    if(busy)return
                                    if(restore)edited=original
                                    if(edited.trim().length<3)return
                                    android.util.Log.w("Foreword-stage","script_review_requested")
                                    editing=false
                                    focus.clearFocus(force=true)
                                    keyboard?.hide()
                                }
                                LaunchedEffect(editing){
                                    android.util.Log.w("Foreword-stage",if(editing)"script_editing_presented" else "script_review_presented")
                                }
                                val scriptFooter=LocalScriptReviewFooter.current
                                val validReview=edited.trim().length>=3
                                val latestFinish by rememberUpdatedState<(Boolean)->Unit>({restore->finishEditing(restore)})
                                DisposableEffect(scriptFooter,editing,busy,validReview){
                                    val registered=if(editing&&scriptFooter!=null)ScriptReviewFooter(!busy,!busy&&validReview,
                                        {latestFinish(true)},{latestFinish(false)})else null
                                    if(registered!=null)scriptFooter?.value=registered
                                    onDispose{
                                        if(registered!=null&&scriptFooter?.value===registered)scriptFooter?.value=null
                                    }
                                }
                                if(editing){
                                    // Bound the editable field so the multiline draft cannot consume the entire
                                    // IME-reduced viewport. Keep normal multiline typing and all text.
                                    OutlinedTextField(edited,{edited=it.take(3500)},Modifier.fillMaxWidth(),label={Text("Roteiro do episódio")},minLines=3,maxLines=5)
                                    if(scriptFooter==null)ActionBar{
                                        TertiaryButton(onClick={finishEditing(true)},enabled=!busy){Text("Restaurar original")}
                                        SecondaryButton(onClick={finishEditing(false)},enabled=!busy&&edited.trim().length>=3){Text("Revisar")}
                                    }
                                }else{
                                    Text(edited)
                                    if(job.stage=="outline"&&job.status=="succeeded")TertiaryButton(onClick={editing=true},enabled=!busy&&scriptFooter?.value==null){Text("Editar roteiro")}
                                }
                                val requestContext = result?.get("request_context") as? JsonObject
                                if (requestContext != null && job.status == "succeeded" && job.stage == "outline") {
                                    val changed=edited!=original
                                    val editedOutline=if(changed)JsonObject(production+("episodes" to JsonArray(episodes.mapIndexed{j,v->if(j==i)JsonObject(ep+("script" to JsonPrimitive(edited.trim())))else v})))else production
                                    val request = episodeRequest(requestContext, editedOutline, i, episodes.size)
                                    if (request != null) {
                                        Text("O roteiro fica salvo. As cenas serão geradas com os serviços gratuitos configurados.",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                                        PrimaryButton(enabled = !busy&&!editing&&edited.trim().length>=3, onClick = {
                                            android.util.Log.w("Foreword-stage","episode_submit_clicked")
                                            busy = true
                                            message = null
                                            scope.launch {
                                                try {
                                                    val capability = api.capabilities()
                                                    check(capability.budgetUsd == 0 && request.target in capability.targets)
                                                    val key=if(changed)SubmissionKeys.editedEpisode(job.id,i,edited.trim())else SubmissionKeys.episode(job.id,i)
                                                    val next = api.submit(request,key)
                                                    message = "Storyboard enviado. Abra a etapa no Estúdio se necessário."
                                                    android.util.Log.w("Foreword-stage","episode_submit_returned")
                                                    android.util.Log.w("Foreword-stage","stage_open_requested")
                                                    open(next.id)
                                                } catch (e: CancellationException) {
                                                    throw e
                                                } catch (e: Exception) {
                                                    // Never log request text, keys, exception messages, or response bodies.
                                                    android.util.Log.w("Foreword-stage","episode transition: "+e.javaClass.simpleName+" at "+e.stackTrace.firstOrNull()?.let{it.className+":"+it.lineNumber})
                                                    message = safeError(e)
                                                } finally {
                                                    busy = false
                                                }
                                            }
                                        }) { Text("Gerar cenas") }
                                    }
                                }
                            }
                        }
                    }
                }
                val scenes = production["scenes"] as? JsonArray
                if(!scenes.isNullOrEmpty()) {
                    Row(Modifier.fillMaxWidth().bringIntoViewRequester(reviewRequester),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
                        SectionTitle("Storyboard · "+scenes.size+" cenas",Modifier.weight(1f))
                    }
                    if(library!=null&&job.status=="succeeded"&&job.stage in setOf("episode","scene")){
                        TertiaryButton(onClick={
                            busy=true;message=null
                            scope.launch{
                                try{library.saveProject(job.id);message="Projeto salvo na biblioteca."}
                                catch(e:CancellationException){throw e}
                                catch(e:Exception){message=safeError(e)}
                                finally{busy=false}
                            }
                        },enabled=!busy){Text("Salvar na biblioteca")}
                    }
                }
                scenes?.forEachIndexed { index, scene ->
                    val obj=scene as? JsonObject
                    val shots=obj?.get("shots") as? JsonArray
                    var expanded by rememberSaveable(index){mutableStateOf(index==0)}
                    StudioRow("Cena ${index+1}",obj?.string("label")?.takeIf{it.isNotBlank()}?:("${shots?.size?:0} planos"),onClick={expanded=!expanded})
                    if(expanded){
                        shots?.forEachIndexed { shotIndex,shot ->
                            (shot as? JsonObject)?.string("line")?.takeIf{it.isNotBlank()}?.let{line->
                                Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(12.dp)){
                                    Text((shotIndex+1).toString().padStart(2,'0'),color=MaterialTheme.colorScheme.primary,style=MaterialTheme.typography.labelLarge)
                                    Text(line,Modifier.weight(1f),style=MaterialTheme.typography.bodyMedium)
                                }
                            }
                        }
                        val request=sceneRequest(job.directionContext,production,index)
                        if(job.status=="succeeded"&&request!=null){
                            SceneDirectionActions(enabled=!busy){brief->
                                busy=true;message=null
                                scope.launch{
                                    try{
                                        val caps=api.capabilities()
                                        check(caps.budgetUsd==0&&request.target in caps.targets)
                                        val next=api.submit(request.copy(brief=brief),SubmissionKeys.scene(job.id,index,brief))
                                        open(next.id)
                                    }catch(e:CancellationException){throw e}
                                    catch(e:Exception){
                                        android.util.Log.w("Foreword-stage","scene transition: "+e.javaClass.simpleName+" at "+e.stackTrace.firstOrNull()?.let{it.className+":"+it.lineNumber})
                                        message=safeError(e)
                                    }
                                    finally{busy=false}
                                }
                            }
                        }else if(job.status=="succeeded"&&job.stage in setOf("episode","scene"))Text("A edição de direção depende do contexto original desta produção.",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            if(busy)CircularProgressIndicator()
            message?.let{Text(it)}
        } }
    }
}

@Composable
internal fun ProviderList(api: ProductionRepository) {
    Text("Configure os serviços que criam seus roteiros e cenas. Somente uso gratuito.",style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
    RemoteList(emptyMessage="Nenhum provedor disponível.",load={api.providers().providers.filter{it.allowed_models.isNotEmpty()}}) { provider,refresh ->
        key(provider) { ProviderEditor(api,provider,refresh) }
    }

}
@Composable
private fun ProviderEditor(api: ProductionRepository,provider: ProviderState,refresh: ()->Unit) {
    val name=when(provider.id){"groq"->"Groq";"openrouter"->"OpenRouter";"cerebras"->"Cerebras";else->provider.id}
    var expanded by remember{mutableStateOf(false)}
    var keyValue by remember{mutableStateOf("")} // Never save secrets in rememberSaveable or logs.
    var models by remember{mutableStateOf(provider.models.toSet())}
    var enabled by remember{mutableStateOf(provider.enabled)}
    var attested by remember{mutableStateOf(provider.free_attested)}
    var trial by remember{mutableStateOf(provider.trial_until.orEmpty())}
    var busy by remember{mutableStateOf(false)}
    var remove by remember{mutableStateOf(false)}
    var message by remember{mutableStateOf<String?>(null)}
    val scope=rememberCoroutineScope()
    Column(Modifier.fillMaxWidth().padding(vertical=8.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)) {
                Surface(color=MaterialTheme.colorScheme.primaryContainer,shape=MaterialTheme.shapes.small,modifier=Modifier.size(44.dp)) {
                    Box(contentAlignment=Alignment.Center){Icon(Icons.Default.Settings,contentDescription="Serviço de IA",tint=MaterialTheme.colorScheme.onPrimaryContainer)}
                }
                Column(Modifier.weight(1f)){Text(name,style=MaterialTheme.typography.titleMedium);Text(when{provider.enabled&&provider.configured->"Configurado e ativado";provider.configured->"Configurado, desativado";else->"Sem credencial"},style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant);if(!expanded&&provider.models.isNotEmpty())Text("${provider.models.size} modelo(s) selecionado(s)",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)}
                TertiaryButton(onClick={expanded=!expanded;if(!expanded)keyValue=""},enabled=!busy&&provider.allowed_models.isNotEmpty()){Text(if(expanded)"Fechar" else if(provider.configured)"Gerenciar" else "Conectar")}
            }
            if(expanded) {
                provider.reason?.let{Text(it.take(200),style=MaterialTheme.typography.bodySmall)}
                provider.rpd?.let{limit->Text(provider.calls24h?.let{"Uso: $it de $limit chamadas locais/dia"}?:"Uso não informado · limite local $limit/dia")}
            }
            if(expanded) {
                OutlinedTextField(keyValue,{keyValue=it},Modifier.fillMaxWidth(),
                    label={Text(if(provider.configured)"Nova chave (opcional)" else "Chave de API")},
                    singleLine=true,visualTransformation=PasswordVisualTransformation(),
                    keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password))
                Text("Modelos disponíveis",style=MaterialTheme.typography.titleMedium)
                provider.allowed_models.forEach{model->
                    Row(Modifier.fillMaxWidth().heightIn(min=48.dp).toggleable(model in models,enabled=!busy,role=Role.Checkbox,
                        onValueChange={checked->
                            if(checked&&models.size<2)models=models+model
                            else if(!checked){models=models-model;if(models.isEmpty())enabled=false}
                        }),verticalAlignment=Alignment.CenterVertically){
                        Checkbox(model in models,onCheckedChange=null)
                        Text(model,Modifier.weight(1f))
                    }
                }
                Row(Modifier.fillMaxWidth().heightIn(min=48.dp).toggleable(enabled,enabled=!busy&&models.isNotEmpty(),role=Role.Switch,onValueChange={enabled=it}),
                    verticalAlignment=Alignment.CenterVertically){
                    Text("Ativar provedor",Modifier.weight(1f));Switch(enabled,onCheckedChange=null)
                }
                Row(Modifier.fillMaxWidth().heightIn(min=48.dp).toggleable(attested,enabled=!busy,role=Role.Checkbox,onValueChange={attested=it}),
                    verticalAlignment=Alignment.CenterVertically){
                    Checkbox(attested,onCheckedChange=null);Text("Confirmo que a conta está limitada ao uso gratuito.")
                }
                if(provider.id=="cerebras")OutlinedTextField(trial,{trial=it},Modifier.fillMaxWidth(),
                    label={Text("Validade gratuita (com fuso horário)")}, supportingText={Text("Ex.: 2027-01-15T00:00:00Z")},singleLine=true)
                PrimaryButton(enabled=!busy&&(!enabled||attested&&models.isNotEmpty()&&(provider.id!="cerebras"||validTrial(trial)))&&(provider.configured||keyValue.isNotBlank()),
                    onClick={
                        val config=ProviderConfig(key=keyValue,models=models.toList(),enabled=enabled,free_attested=attested,
                            trial_until=trial.trim().takeIf{it.isNotBlank()},rpm=provider.rpm?:5,rpd=provider.rpd?:20)
                        keyValue="";busy=true;message=null
                        scope.launch{
                            try{api.configure(provider.id,config);expanded=false;refresh()}
                            catch(e:CancellationException){throw e}
                            catch(e:Exception){message=safeError(e)}
                            finally{busy=false}
                        }
                    },modifier=Modifier.fillMaxWidth()){Text("Salvar configuração")}
                if(provider.configured)DestructiveButton(onClick={remove=true},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text("Remover credencial")}
            }
            var testOpen by rememberSaveable{mutableStateOf(false)}
            if (expanded && api is ProviderTestRepository && provider.configured && provider.enabled && provider.free_attested) {
                TertiaryButton(onClick={testOpen=!testOpen}){Text(if(testOpen)"Fechar teste" else "Validar modelo")}
                if(testOpen)ProviderTestPanel(api,provider)
            }
            if(busy)CircularProgressIndicator()
            message?.let{Text(it,color=MaterialTheme.colorScheme.error)}
    }
    HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
    if(remove)AlertDialog(onDismissRequest={remove=false},title={Text("Remover credencial?")},
        text={Text("A chave será apagada do servidor e não poderá ser recuperada pelo aplicativo. Para pausar o uso sem perder a chave, desative o provedor nas configurações.")},
        confirmButton={DestructiveButton(onClick={
            remove=false;busy=true;keyValue=""
            scope.launch{
                try{api.remove(provider.id);refresh()}
                catch(e:CancellationException){throw e}
                catch(e:Exception){message=safeError(e)}
                finally{busy=false}
            }
        }){Text("Remover")}},dismissButton={TertiaryButton(onClick={remove=false}){Text("Voltar")}})
}
private fun episodeRequest(
    context: JsonObject, outline: JsonObject, episode: Int, parts: Int
): ProductionRequest? {
    val duration = context.string("duration").toIntOrNull()?.takeIf { it in 15..90 } ?: return null
    val theme = context.string("theme").takeIf { IdeaPrompt.valid(it) } ?: return null
    val category = context.string("category").takeIf { it.isNotBlank() } ?: return null
    val narrator = outline.string("narratorVoice").takeIf { it.isNotBlank() } ?: return null
    val world = outline.string("world").takeIf { it.isNotBlank() } ?: return null
    val genre = outline.string("genre").takeIf { it.isNotBlank() } ?: return null
    if (parts !in 1..8 || episode !in 0 until parts) return null
    return ProductionRequest(
        operation = "episode", category = category, theme = theme, parts = parts,
        target = context.string("target").ifBlank { "auto" }, duration = duration,
        narrator = narrator, world = world, genre = genre, outline = outline, episode = episode
    )
}

private fun validTrial(value: String): Boolean =
    runCatching {
        val now = java.time.Instant.now()
        val expiry = java.time.OffsetDateTime.parse(value.trim()).toInstant()
        expiry.isAfter(now) && !expiry.isAfter(now.plusSeconds(31L * 86400))
    }
        .getOrDefault(false)

private fun stageLabel(stage: String?) = when (stage) {
    "idea" -> "Ideia"
    "outline" -> "Roteiro"
    "episode" -> "Storyboard"
    "scene" -> "Cena"
    "storyboard" -> "Storyboard"
    else -> null
}

@Composable
private fun <T> RemoteList(
    emptyMessage: String,
    load: suspend () -> List<T>,
    follow: ((List<T>) -> Boolean)? = null,
    title:String?=null,
    toolbar:Boolean=true,
    row: @Composable (T, () -> Unit) -> Unit
) {
    val owner = LocalLifecycleOwner.current
    val latestLoad by rememberUpdatedState(load)
    val latestFollow by rememberUpdatedState(follow)
    var attempt by remember { mutableIntStateOf(0) }
    var items by remember { mutableStateOf<List<T>?>(null) }
    var failed by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    LaunchedEffect(owner, attempt) {
        owner.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            do {
                loading = true
                try {
                    items = latestLoad()
                    failed = false
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) {
                    failed = true
                } finally {
                    loading = false
                }
                val shouldFollow = latestFollow?.let { check -> failed || (items?.let(check) == true) } ?: false
                if (shouldFollow) delay(if (failed) 15_000 else 5_000)
            } while (shouldFollow)
        }
    }
    val current = items
    if ((toolbar && current != null) || failed || title!=null) {
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.End,verticalAlignment=Alignment.CenterVertically){
            title?.let{SectionTitle(it,Modifier.weight(1f))}
            if(failed) SecondaryButton(onClick={attempt++},enabled=!loading){Text("Tentar novamente")}
            else IconButton(onClick={attempt++},enabled=!loading){Icon(androidx.compose.material.icons.Icons.Default.Refresh,"Atualizar lista")}
        }
    }
    if (failed) Text(
        if (current == null) "Falha ao carregar. Confira a conexão e a sessão."
        else "Conexão indisponível. Mostrando a última consulta.",
        color = MaterialTheme.colorScheme.error
    )
    if (loading && current == null) { Text("Carregando…",style=MaterialTheme.typography.bodySmall);LinearProgressIndicator(Modifier.fillMaxWidth()) }
    current?.let { list ->
        if (list.isEmpty()) EmptyStudio(emptyMessage,"Os itens aparecerão aqui após a criação.")
        else list.forEach { row(it) { attempt++ } }
    }
}

@Composable internal fun UsagePanel(api:ProductionRepository) {
    RemoteList(emptyMessage="Nenhum consumo registrado.",load={api.providers().providers}) { provider,_ ->
        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
            Icon(Icons.Default.Settings,"Serviço de IA",modifier=Modifier.size(20.dp),tint=MaterialTheme.colorScheme.onSurfaceVariant)
            SectionTitle(when(provider.id){"groq"->"Groq";"openrouter"->"OpenRouter";"cerebras"->"Cerebras";else->provider.id})
        }
        provider.calls24h?.let{Text("$it chamadas nas últimas 24 horas",style=MaterialTheme.typography.bodyMedium)}?:Text("Consumo ainda não informado",style=MaterialTheme.typography.bodySmall)
        provider.rpd?.let{limit->provider.calls24h?.let{calls->if(limit>0)LinearProgressIndicator(progress={(calls.toFloat()/limit).coerceIn(0f,1f)},modifier=Modifier.fillMaxWidth())}}
        Text("Limite local: "+(provider.rpd?.toString()?:"não informado"),style=MaterialTheme.typography.bodySmall)
    }
}

@Composable private fun ProjectTile(project:ProjectSummary,onOpen:()->Unit,onOpenJob:((String)->Unit)?=null,library:ProjectLibraryRepository?=null,refresh:()->Unit={}) {
    var menu by remember{mutableStateOf(false)}
    var rename by remember{mutableStateOf(false)}
    var remove by remember{mutableStateOf(false)}
    var name by remember(project.title){mutableStateOf(project.title)}
    var busy by remember{mutableStateOf(false)}
    var message by remember{mutableStateOf<String?>(null)}
    val scope=rememberCoroutineScope()
    fun act(block:suspend ()->Unit){
        if(busy)return;busy=true;message=null
        scope.launch{
            try{block();refresh()}
            catch(e:CancellationException){throw e}
            catch(e:Exception){message=safeError(e)}
            finally{busy=false}
        }
    }
    val media=LocalStudioMedia.current
    val preview=project.jobId?.let{media?.get(it)}
    Row(Modifier.fillMaxWidth().padding(vertical=6.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)) {
        Box(Modifier.width(74.dp).height(64.dp).clip(MaterialTheme.shapes.small).background(MaterialTheme.colorScheme.surfaceContainerHigh),contentAlignment=Alignment.Center){if(preview?.frame!=null)Image(preview.frame,null,Modifier.fillMaxSize(),contentScale=ContentScale.Crop) else FilmMark()}
        Column(Modifier.weight(1f).heightIn(min=48.dp).clickable(role=Role.Button,onClick=onOpen),verticalArrangement=Arrangement.Center){Text(project.title,style=MaterialTheme.typography.titleMedium);Text("Storyboard salvo",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant);project.createdAt?.take(10)?.let{Text(it,style=MaterialTheme.typography.labelSmall,color=MaterialTheme.colorScheme.onSurfaceVariant)}}
        Box{IconButton(onClick={menu=true},enabled=!busy){Icon(Icons.Default.MoreVert,"Opções do projeto")}
            DropdownMenu(expanded=menu,onDismissRequest={menu=false}){
                DropdownMenuItem(text={Text("Abrir storyboard")},onClick={menu=false;onOpen()})
                val jobId=project.jobId
                if(jobId!=null&&onOpenJob!=null)DropdownMenuItem(text={Text("Abrir produção")},onClick={menu=false;onOpenJob(jobId)})
                if(library!=null){
                    DropdownMenuItem(text={Text("Renomear")},onClick={menu=false;name=project.title;rename=true})
                    DropdownMenuItem(text={Text(if(jobId!=null)"Remover da biblioteca" else "Sem produção recuperável")},enabled=jobId!=null,onClick={menu=false;remove=true})
                }
            }}
    }
    if(busy){Text("Atualizando projeto…",style=MaterialTheme.typography.bodySmall);LinearProgressIndicator(Modifier.fillMaxWidth())}
    message?.let{Text(it,color=MaterialTheme.colorScheme.error,style=MaterialTheme.typography.bodySmall)}
    if(rename&&library!=null)AlertDialog(onDismissRequest={rename=false},title={Text("Renomear projeto")},text={
        OutlinedTextField(name,{name=it.take(160)},label={Text("Nome do projeto")},singleLine=true,modifier=Modifier.fillMaxWidth().semantics{contentDescription="Nome do projeto"})
    },confirmButton={PrimaryButton(enabled=name.trim().isNotEmpty()&&name.trim()!=project.title,onClick={rename=false;act{library.renameProject(project.id,project.title,name.trim())}}){Text("Salvar nome")}},dismissButton={TertiaryButton(onClick={rename=false}){Text("Cancelar")}})
    if(remove&&library!=null)AlertDialog(onDismissRequest={remove=false},title={Text("Remover projeto da biblioteca?")},text={Text("A produção e o storyboard continuam no Estúdio. Você poderá salvar uma nova cópia na biblioteca; o nome personalizado será perdido.")},confirmButton={DestructiveButton(onClick={remove=false;act{library.removeProject(project.id,project.title)}}){Text("Remover")}},dismissButton={TertiaryButton(onClick={remove=false}){Text("Manter")}})
    HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
}

private fun sceneRequest(context:JsonObject?,board:JsonObject,index:Int):ProductionRequest? {
    val raw=context?:return null
    val outline=raw["outline"] as? JsonObject?:return null
    val episode=raw.string("episode").toIntOrNull()?:return null
    val parts=raw.string("parts").toIntOrNull()?:return null
    val scenes=board["scenes"] as? JsonArray?:return null
    if(index !in scenes.indices || index !in 0..31)return null
    val base=episodeRequest(raw,outline,episode,parts)?:return null
    return base.copy(operation="scene",board=board,scene=index)
}
@OptIn(ExperimentalLayoutApi::class)
@Composable private fun SceneDirectionActions(enabled:Boolean,onSubmit:(String)->Unit) {
    var editing by rememberSaveable{mutableStateOf(false)}
    var confirming by rememberSaveable{mutableStateOf(false)}
    var brief by rememberSaveable{mutableStateOf("")}
    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        SecondaryButton(onClick={editing=true},enabled=enabled){Text("Editar direção")}
        TertiaryButton(onClick={brief="";confirming=true},enabled=enabled){Text("Regenerar cena")}
    }
    if(editing)AlertDialog(onDismissRequest={editing=false},title={Text("Editar direção da cena")},
        text={Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text("Descreva a mudança de enquadramento, luz ou movimento. As falas serão preservadas.")
            OutlinedTextField(brief,{brief=it.take(500)},label={Text("Orientação de direção")},minLines=3,maxLines=5)
        }},confirmButton={PrimaryButton(enabled=brief.isNotBlank(),onClick={editing=false;confirming=true}){Text("Revisar")}},
        dismissButton={TertiaryButton(onClick={editing=false}){Text("Cancelar")}})
    if(confirming)AlertDialog(onDismissRequest={confirming=false},title={Text("Regenerar esta cena?")},
        text={Text("Uma nova versão será gerada. As outras cenas e a produção original serão preservadas. A solicitação usa a cota do provedor de IA.")},
        confirmButton={PrimaryButton(onClick={confirming=false;onSubmit(brief.trim());brief=""}){Text("Gerar nova versão")}},
        dismissButton={TertiaryButton(onClick={confirming=false}){Text("Manter")}})
}
