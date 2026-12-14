package com.petherson.avc

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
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
    var selected by remember { mutableStateOf<Long?>(null) }
    val id=selected
    if(id==null) {
        RemoteList(emptyMessage="Nenhum projeto salvo.",load=api::projects) { project,_ ->
            OutlinedCard(onClick={selected=project.id},modifier=Modifier.fillMaxWidth()) {
                ListItem(headlineContent={Text(project.title)},supportingContent={Text("Projeto #"+project.id)},trailingContent={Text("›")})
            }
        }
    } else {
        TextButton(onClick={selected=null}) { Text("Voltar aos projetos") }
        RemoteList(emptyMessage="Projeto indisponível.",load={listOf(api.project(id))}) { project,_ ->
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
        }
    }
}

@Composable
internal fun JobList(api: ProductionRepository) {
    var selected by remember { mutableStateOf<String?>(null) }
    val id=selected
    if(id==null) {
        Text("As tarefas remotas continuam no servidor quando você sai do aplicativo.",style=MaterialTheme.typography.bodyMedium)
        RemoteList(emptyMessage="Nenhuma tarefa de produção.",load=api::jobs) { job,_ ->
            OutlinedCard(onClick={selected=job.id},modifier=Modifier.fillMaxWidth()) {
                ListItem(headlineContent={Text(statusLabel(job.status))},
                    supportingContent={Text((job.model?:job.provider)+" · "+job.id.take(8))},
                    trailingContent={Text("›")})
            }
        }
    } else {
        TextButton(onClick={selected=null}) { Text("Voltar às tarefas") }
        RemoteList(emptyMessage="Tarefa indisponível.",load={listOf(api.job(id))}) { job,refresh ->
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
            val production=job.result?.get("production") as? JsonObject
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
                            }
                        }
                    }
                }
                if(episodes!=null)Text("Planejamento recuperado. Cenas e renderização são etapas distintas.")
            }
            if(busy)CircularProgressIndicator()
            message?.let{Text(it)}
        }
    }
}

@Composable
internal fun ProviderList(api: ProductionRepository) {
    Text("Utilize somente credenciais da sua conta e modelos gratuitos. Nunca compartilhe senhas ou chaves.",style=MaterialTheme.typography.bodyMedium)
    RemoteList(emptyMessage="Nenhum provedor disponível.",load={api.providers().providers}) { provider,refresh ->
        key(provider.id) { ProviderEditor(api,provider,refresh) }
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
    var trial by remember{mutableStateOf("")}
    var busy by remember{mutableStateOf(false)}
    var remove by remember{mutableStateOf(false)}
    var message by remember{mutableStateOf<String?>(null)}
    val scope=rememberCoroutineScope()
    OutlinedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
            Text(name,style=MaterialTheme.typography.titleLarge)
            Text(when{provider.enabled&&provider.configured->"Ativo";provider.configured->"Configurado, desativado";else->"Sem credencial"})
            provider.reason?.let{Text(it.take(200),style=MaterialTheme.typography.bodySmall)}
            provider.rpd?.let{Text("Limite diário: $it chamadas")}
            provider.models.forEach{Text(it,style=MaterialTheme.typography.bodySmall)}
            TextButton(onClick={expanded=!expanded;if(!expanded)keyValue=""},enabled=!busy){Text(if(expanded)"Fechar" else "Configurar")}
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
                    label={Text("Validade gratuita (AAAA-MM-DD)")},singleLine=true)
                Button(enabled=!busy&&(!enabled||attested&&models.isNotEmpty())&&(provider.configured||keyValue.isNotBlank()),
                    onClick={
                        val config=ProviderConfig(key=keyValue,models=models.toList(),enabled=enabled,free_attested=attested,
                            trial_until=trial.takeIf{it.isNotBlank()},rpm=provider.rpm?:5,rpd=provider.rpd?:20)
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
@Composable
private fun <T> RemoteList(emptyMessage:String,load:suspend()->List<T>,row:@Composable (T,()->Unit)->Unit) {
    var attempt by remember{mutableIntStateOf(0)}
    val latestLoad by rememberUpdatedState(load)
    var result by remember{mutableStateOf<Result<List<T>>?>(null)}
    LaunchedEffect(attempt){
        result=null
        try{result=Result.success(latestLoad())}
        catch(e:CancellationException){throw e}
        catch(e:Exception){result=Result.failure(e)}
    }
    val current=result
    if(current?.isSuccess==true)TextButton(onClick={attempt++}){Text("Atualizar lista")}
    when{
        current==null->CircularProgressIndicator()
        current.isFailure->{
            Text("Falha ao carregar. Confira a conexão e a sessão.")
            OutlinedButton(onClick={attempt++},modifier=Modifier.fillMaxWidth()){Text("Tentar novamente")}
        }
        else->current.getOrThrow().let{items->
            if(items.isEmpty())Text(emptyMessage) else items.forEach{row(it){attempt++}}
        }
    }
}
