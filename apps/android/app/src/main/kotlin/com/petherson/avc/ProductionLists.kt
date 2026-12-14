package com.petherson.avc

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.petherson.avc.contracts.*
import com.petherson.avc.platform.ApiFailure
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
private fun safeError(e: Exception) = when((e as? ApiFailure)?.status) {
    401,403 -> "Sessão expirada ou acesso recusado. Entre novamente."
    409 -> "O estado mudou no servidor. Atualize a lista."
    422 -> "Configuração recusada pelo servidor. Confira os dados selecionados."
    429 -> "Limite de uso atingido. Confira a política gratuita do provedor."
    else -> "Não foi possível confirmar a operação. Verifique a conexão antes de tentar novamente."
}
@Composable
internal fun ProjectList(api: ProductionRepository) {
    var selected by rememberSaveable { mutableStateOf<Long?>(null) }
    val id=selected
    if(id==null) {
        RemoteList(emptyMessage="Nenhum projeto salvo.",load=api::projects) { project,_ ->
            OutlinedCard(onClick={selected=project.id},modifier=Modifier.fillMaxWidth()) {
                ListItem(headlineContent={Text(project.title)},supportingContent={Text("Projeto #"+project.id)},trailingContent={Text("›")})
            }
        }
    } else {
        TextButton(onClick={selected=null}) { Text("Voltar aos projetos") }
        key(id) { RemoteList(emptyMessage="Projeto indisponível.",load={listOf(api.project(id))}) { project,_ ->
            Text(project.title,style=MaterialTheme.typography.titleLarge)
            val board=project.storyboard
            val scenes=board["scenes"] as? JsonArray
            Text("Storyboard recuperado do servidor.",style=MaterialTheme.typography.bodyMedium)
            scenes?.forEachIndexed { i,scene ->
                val value=scene as? JsonObject
                OutlinedCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        Text("Cena "+(i+1),style=MaterialTheme.typography.titleMedium)
                        value?.let { v ->
                            val title=v.string("title").ifBlank{v.string("description")}
                            if(title.isNotBlank())Text(title.take(500))
                            val shots=v["shots"] as? JsonArray
                            shots?.forEach { shot -> (shot as? JsonObject)?.string("line")?.takeIf{it.isNotBlank()}?.let{Text(it)} }
                        }
                    }
                }
            }
            Text("A renderização nativa deste storyboard ainda não está disponível.")
        } }
    }
}

@Composable
internal fun JobList(api: ProductionRepository, requestedJob: String? = null, onRequestConsumed: () -> Unit = {}) {
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(requestedJob) {
        if (requestedJob != null) {
            selected = requestedJob
            onRequestConsumed()
        }
    }
    val id=selected
    if(id==null) {
        Text("As tarefas remotas continuam no servidor quando você sai do aplicativo.",style=MaterialTheme.typography.bodyMedium)
        RemoteList(emptyMessage="Nenhuma tarefa de produção.",load=api::jobs, follow={ jobs -> jobs.any { !it.terminal } }) { job,_ ->
            OutlinedCard(onClick={selected=job.id},modifier=Modifier.fillMaxWidth()) {
                ListItem(headlineContent={Text(statusLabel(job.status))},
                    supportingContent={Text(listOfNotNull(stageLabel(job.stage), job.model ?: job.provider, job.id.take(8)).joinToString(" · "))},
                    trailingContent={Text("›")})
            }
        }
    } else {
        TextButton(onClick={selected=null}) { Text("Voltar às tarefas") }
        key(id) { RemoteList(emptyMessage="Tarefa indisponível.",load={listOf(api.job(id))}, follow={ jobs -> jobs.any { !it.terminal } }) { job,refresh ->
            val scope=rememberCoroutineScope()
            var confirm by remember { mutableStateOf(false) }
            var busy by remember { mutableStateOf(false) }
            var message by remember { mutableStateOf<String?>(null) }
            Text(statusLabel(job.status),style=MaterialTheme.typography.titleLarge)
            Text(job.id.take(8)+" · "+(job.model?:job.provider),style=MaterialTheme.typography.bodyMedium)
            job.errorCode?.let{Text("Código da falha: "+it.take(100),color=MaterialTheme.colorScheme.error)}
            if(job.status in setOf("queued","running")) {
                OutlinedButton(onClick={confirm=true},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text("Cancelar tarefa")}
            }
            if(confirm) AlertDialog(onDismissRequest={confirm=false},title={Text("Cancelar produção?")},
                text={Text("O cancelamento será solicitado ao servidor. Sair desta tela não cancela a tarefa.")},
                confirmButton={TextButton(onClick={
                    confirm=false;busy=true
                    scope.launch {
                        try { api.cancel(job.id);refresh() }
                        catch(e:CancellationException){throw e}
                        catch(e:Exception){message=safeError(e)}
                        finally{busy=false}
                    }
                }){Text("Cancelar tarefa")}},
                dismissButton={TextButton(onClick={confirm=false}){Text("Manter")}})
            if (com.petherson.avc.contracts.SubmissionKeys.canResume(job.status, job.errorCode, job.attempt)) {
                OutlinedButton(enabled = !busy, modifier = Modifier.fillMaxWidth(), onClick = {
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
            if(production!=null) {
                Text(production.string("title").ifBlank{"Resultado da etapa"},style=MaterialTheme.typography.titleMedium)
                val episodes=production["episodes"] as? JsonArray
                episodes?.forEachIndexed { i,item ->
                    val ep=item as? JsonObject
                    if(ep!=null) {
                        OutlinedCard(Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                                Text("Episódio "+(i+1)+" · "+ep.string("title"),style=MaterialTheme.typography.titleMedium)
                                Text(ep.string("script"))
                                val requestContext = result?.get("request_context") as? JsonObject
                                if (requestContext != null && job.status == "succeeded" && job.stage == "outline") {
                                    val request = episodeRequest(requestContext, production, i, episodes.size)
                                    if (request != null) {
                                        OutlinedButton(enabled = !busy, onClick = {
                                            busy = true
                                            message = null
                                            scope.launch {
                                                try {
                                                    val capability = api.capabilities()
                                                    check(capability.budgetUsd == 0 && request.target in capability.targets)
                                                    val next = api.submit(request, com.petherson.avc.contracts.SubmissionKeys.episode(job.id, i))
                                                    selected = next.id
                                                } catch (e: CancellationException) {
                                                    throw e
                                                } catch (e: Exception) {
                                                    message = safeError(e)
                                                } finally {
                                                    busy = false
                                                }
                                            }
                                        }) { Text("Gerar storyboard") }
                                    }
                                }
                            }
                        }
                    }
                }
                val scenes = production["scenes"] as? JsonArray
                scenes?.forEachIndexed { index, scene ->
                    val shots = (scene as? JsonObject)?.get("shots") as? JsonArray
                    Text("Cena ${index + 1}", style = MaterialTheme.typography.titleMedium)
                    shots?.forEach { shot ->
                        (shot as? JsonObject)?.string("line")
                            ?.takeIf { it.isNotBlank() }?.let { Text(it) }
                    }
                }
            }
            if (job.status == "succeeded" && job.stage == "episode" && api is RenderRepository) {
                HorizontalDivider()
                RenderPanel(api, api, job.id)
            }
            if(busy)CircularProgressIndicator()
            message?.let{Text(it)}
        } }
    }
}

@Composable
internal fun ProviderList(api: ProductionRepository) {
    Text("Utilize somente credenciais da sua conta e modelos gratuitos. Nunca compartilhe senhas ou chaves.",style=MaterialTheme.typography.bodyMedium)
    RemoteList(emptyMessage="Nenhum provedor disponível.",load={api.providers().providers}) { provider,refresh ->
        key(provider) { ProviderEditor(api,provider,refresh) }
    }
    OutlinedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
            Text("Kaggle",style=MaterialTheme.typography.titleMedium)
            Text("Executor de produção indisponível. A credencial de desenvolvimento não é compartilhada.")
        }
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
    OutlinedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
            Text(name,style=MaterialTheme.typography.titleLarge)
            Text(when{provider.enabled&&provider.configured->"Ativo";provider.configured->"Configurado, desativado";else->"Sem credencial"})
            provider.reason?.let{Text(it.take(200),style=MaterialTheme.typography.bodySmall)}
            provider.rpd?.let{Text("Limite local: $it chamadas/dia · usadas: ${provider.calls24h ?: 0}")}
            if (provider.configured) Text("Chave salva; a validade depende do resultado do teste e da cota oficial.", style = MaterialTheme.typography.bodySmall)
            provider.models.forEach{Text(it,style=MaterialTheme.typography.bodySmall)}
            TextButton(onClick={expanded=!expanded;if(!expanded)keyValue=""},enabled=!busy&&provider.allowed_models.isNotEmpty()){Text(if(expanded)"Fechar" else "Configurar")}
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
                Button(enabled=!busy&&(!enabled||attested&&models.isNotEmpty()&&(provider.id!="cerebras"||validTrial(trial)))&&(provider.configured||keyValue.isNotBlank()),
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
                if(provider.configured)OutlinedButton(onClick={remove=true},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text("Remover credencial")}
            }
            if (!expanded && api is ProviderTestRepository && provider.configured && provider.enabled && provider.free_attested) {
                ProviderTestPanel(api, provider)
            }
            if(busy)CircularProgressIndicator()
            message?.let{Text(it,color=MaterialTheme.colorScheme.error)}
        }
    }
    if(remove)AlertDialog(onDismissRequest={remove=false},title={Text("Remover credencial?")},
        text={Text("A chave desta conta será removida do servidor.")},
        confirmButton={TextButton(onClick={
            remove=false;busy=true;keyValue=""
            scope.launch{
                try{api.remove(provider.id);refresh()}
                catch(e:CancellationException){throw e}
                catch(e:Exception){message=safeError(e)}
                finally{busy=false}
            }
        }){Text("Remover")}},dismissButton={TextButton(onClick={remove=false}){Text("Voltar")}})
}
private fun episodeRequest(
    context: JsonObject, outline: JsonObject, episode: Int, parts: Int
): ProductionRequest? {
    val duration = context.string("duration").toIntOrNull()?.takeIf { it in 15..90 } ?: return null
    val theme = context.string("theme").takeIf { it.isNotBlank() && it.length <= 90 } ?: return null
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
    if (current != null || failed) {
        TextButton(onClick = { attempt++ }, enabled = !loading) {
            Text(if (failed) "Tentar novamente" else "Atualizar lista")
        }
    }
    if (failed) Text(
        if (current == null) "Falha ao carregar. Confira a conexão e a sessão."
        else "Conexão indisponível. Mostrando a última consulta.",
        color = MaterialTheme.colorScheme.error
    )
    if (loading && current == null) CircularProgressIndicator()
    current?.let { list ->
        if (list.isEmpty()) Text(emptyMessage)
        else list.forEach { row(it) { attempt++ } }
    }
}
