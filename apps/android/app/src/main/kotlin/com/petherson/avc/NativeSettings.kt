package com.petherson.avc

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.petherson.avc.platform.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable internal fun AppearanceSettings() {
    Text("Aparência", style = MaterialTheme.typography.titleLarge)
    Text("O aplicativo acompanha o tema claro ou escuro do Android.")
    val context = LocalContext.current
    TertiaryButton(onClick = { context.startActivity(android.content.Intent(android.provider.Settings.ACTION_DISPLAY_SETTINGS)) }) {
        Text("Abrir configurações de tela")
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable internal fun UpdateSettingsScreen(canInstall: Boolean = true) {
    val ctx = LocalContext.current
    if(AppSessionFactory.isolated(ctx.applicationContext as android.app.Application)){
        Text("Atualizações desativadas na prévia isolada.")
        return
    }
    val client = remember(ctx) { NativeUpdateClient(ctx.applicationContext) }
    val scope = rememberCoroutineScope()
    val production = ctx.packageName == "com.petherson.avc"
    var settings by remember { mutableStateOf<UpdateSettings?>(null) }
    var offer by remember { mutableStateOf<UpdateOffer?>(null) }
    var ready by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var progress by remember { mutableFloatStateOf(0f) }
    var message by remember { mutableStateOf<String?>(null) }
    fun action(block: suspend () -> Unit) {
        if (busy) return
        busy = true; message = null
        scope.launch {
            try { block(); settings = client.settings() }
            catch (e: CancellationException) { throw e }
            catch (_: Exception) { message = "Atualização indisponível. Verifique a conexão, o canal e o espaço livre." }
            finally { busy = false }
        }
    }
    LaunchedEffect(client) {
        try { settings = client.settings() }
        catch (e: CancellationException) { throw e }
        catch (_: Exception) { message = "Não foi possível ler as configurações de atualização." }
    }
    if (settings == null && message == null) {
        Text("Carregando configurações de atualização…", style = MaterialTheme.typography.bodyMedium)
        LinearProgressIndicator(Modifier.fillMaxWidth())
    }
    settings?.let { current ->
        Surface(color=MaterialTheme.colorScheme.surfaceContainer,shape=MaterialTheme.shapes.medium,modifier=Modifier.fillMaxWidth()) { Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){Text("Versão instalada",style=MaterialTheme.typography.labelLarge);Text(current.installedName,style=MaterialTheme.typography.headlineMedium)} }
        SectionTitle("Canal de atualização")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("experimental","stable").forEach { channel ->
                SelectionChip(selected = current.channel == channel, enabled = !busy,
                    onClick = { action { client.configure(channel,current.auto,current.wifi); offer = null; ready = false } },
                    modifier = Modifier.heightIn(min = 48.dp),
                    label = { Text(if (channel == "stable") "Estável" else "Experimental") })
            }
        }
        Row(Modifier.fillMaxWidth().heightIn(min=48.dp).toggleable(current.wifi, enabled = !busy, role=Role.Switch,
            onValueChange={ value -> action { client.configure(current.channel,current.auto,value); offer=null; ready=false } }),
            verticalAlignment = Alignment.CenterVertically) {
            Text("Baixar somente por Wi-Fi",Modifier.weight(1f))
            Switch(current.wifi,onCheckedChange=null,enabled=!busy)
        }
        PrimaryButton(enabled = production && !busy,onClick={ action {
            offer = client.check(); ready=false; progress=0f
            if(offer==null) message="Nenhuma atualização disponível."
        }},modifier=Modifier.fillMaxWidth()) { Text("Verificar atualizações") }
        if (!production) Text("O preview não consulta nem instala atualizações de produção.")
        offer?.let { item ->
            Text(item.versionName,style=MaterialTheme.typography.titleMedium)
            Text(item.changelog)
            if (busy || ready || progress > 0f) LinearProgressIndicator(progress={progress},modifier=Modifier.fillMaxWidth())
            SecondaryButton(enabled=!busy && !ready,onClick={action {
                client.download { received,total ->
                    // State is updated on the Compose scope, not the IO thread.
                    scope.launch { progress = if(total>0) (received.toDouble()/total).toFloat().coerceIn(0f,1f) else 0f }
                };ready=true;message="APK verificado."
            }},modifier=Modifier.fillMaxWidth()){Text("Baixar / retomar")}
            if (ready) PrimaryButton(enabled=production && !busy && canInstall && !current.pendingInstall,
                onClick={action {
                    when(client.install(idle=canInstall)) {
                        InstallSubmission.PERMISSION_REQUIRED -> {
                            ctx.startActivity(client.installPermissionIntent())
                            message="Autorize a instalação e volte para confirmar."
                        }
                        InstallSubmission.SUBMITTED -> message="Confirme a atualização no Android."
                    }
                }},modifier=Modifier.fillMaxWidth()){Text("Instalar atualização")}
        }
        if(current.pendingInstall) Text("Existe uma instalação pendente. Confirme pelo Android.")
        if(current.history.isNotBlank()) Text(current.history,style=MaterialTheme.typography.bodySmall)
    }
    if(busy) CircularProgressIndicator()
    message?.let { Text(it) }
}
