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

@Composable internal fun PrivacySettings() {
    val ctx = LocalContext.current
    val prefs = remember(ctx) { LocalPreferences(ctx.applicationContext) }
    val allowed by prefs.allowCapture.collectAsStateWithLifecycle(initialValue = false)
    val scope = rememberCoroutineScope()
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(allowed, enabled = !saving, role = Role.Switch,
        onValueChange = { value ->
            saving = true; error = false
            scope.launch {
                try { prefs.setAllowCapture(value) }
                catch (e: CancellationException) { throw e }
                catch (_: Exception) { error = true }
                finally { saving = false }
            }
        }), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text("Permitir capturas de tela")
            Text("Senhas e credenciais continuam protegidas.", style = MaterialTheme.typography.bodySmall)
        }
        Switch(checked = allowed, onCheckedChange = null, enabled = !saving)
    }
    if (error) Text("Não foi possível salvar a preferência.", color = MaterialTheme.colorScheme.error)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable internal fun UpdateSettingsScreen(canInstall: Boolean = true) {
    val ctx = LocalContext.current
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
    settings?.let { current ->
        Text("Versão instalada: " + current.installedName, style = MaterialTheme.typography.titleMedium)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("experimental","stable").forEach { channel ->
                FilterChip(selected = current.channel == channel, enabled = !busy,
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
        Button(enabled = production && !busy,onClick={ action {
            offer = client.check(); ready=false; progress=0f
            if(offer==null) message="Nenhuma atualização disponível."
        }},modifier=Modifier.fillMaxWidth()) { Text("Verificar atualizações") }
        if (!production) Text("O preview não consulta nem instala atualizações de produção.")
        offer?.let { item ->
            Text(item.versionName,style=MaterialTheme.typography.titleMedium)
            Text(item.changelog)
            if (busy || ready || progress > 0f) LinearProgressIndicator(progress={progress},modifier=Modifier.fillMaxWidth())
            OutlinedButton(enabled=!busy && !ready,onClick={action {
                client.download { received,total ->
                    // State is updated on the Compose scope, not the IO thread.
                    scope.launch { progress = if(total>0) (received.toDouble()/total).toFloat().coerceIn(0f,1f) else 0f }
                };ready=true;message="APK verificado."
            }},modifier=Modifier.fillMaxWidth()){Text("Baixar / retomar")}
            if (ready) Button(enabled=production && !busy && canInstall && !current.pendingInstall,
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
