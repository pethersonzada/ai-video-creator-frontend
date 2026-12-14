package com.petherson.avc

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.petherson.avc.platform.JobNotifications
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun NotificationSettings(accountId: String, onOpenJob: (String) -> Unit) {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    var settings by remember(accountId) { mutableStateOf<JobNotifications.Settings?>(null) }
    var busy by remember(accountId) { mutableStateOf(false) }
    var message by remember(accountId) { mutableStateOf<String?>(null) }

    suspend fun refresh() {
        settings = withContext(Dispatchers.IO) { JobNotifications.settings(context, accountId) }
    }
    fun update(enabled: Boolean) {
        if (busy) return
        busy = true
        message = null
        scope.launch {
            try {
                val ok = withContext(Dispatchers.IO) { JobNotifications.setEnabled(context, accountId, enabled) }
                if (!ok) message = "Mantenha a sessão conectada e permita notificações no Android."
                refresh()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                message = "Não foi possível alterar as notificações."
            } finally { busy = false }
        }
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) update(true) else message = "Permissão de notificações não concedida."
    }
    LaunchedEffect(accountId) {
        try { refresh() }
        catch (e: CancellationException) { throw e }
        catch (_: Exception) { message = "Não foi possível consultar as preferências." }
    }
    Text("Avisos de produção", style = MaterialTheme.typography.titleLarge)
    Text("Receba avisos quando uma etapa terminar, falhar ou for interrompida. O Android agenda consultas em intervalos de 15 minutos ou mais.",
        style = MaterialTheme.typography.bodyMedium)
    settings?.let { current ->
        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(current.enabled, enabled = !busy,
            role = Role.Switch, onValueChange = { enabled ->
                if (!enabled) update(false)
                else if (!current.persistentSession) message = "Entre com a opção Manter sessão conectada."
                else if (Build.VERSION.SDK_INT >= 33 && !current.permission) permission.launch(Manifest.permission.POST_NOTIFICATIONS)
                else update(true)
            }), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Notificações de tarefas")
                if (!current.persistentSession) Text("Requer sessão mantida", style = MaterialTheme.typography.bodySmall)
                if (!current.permission) Text("Permissão desativada no Android", style = MaterialTheme.typography.bodySmall)
            }
            Switch(checked = current.enabled, onCheckedChange = null, enabled = !busy)
        }
        Text("A entrega depende de rede, bateria e permissão. Após forçar a parada, reabra o aplicativo. Nenhum prompt ou segredo aparece na notificação.",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        HorizontalDivider()
        Text("Histórico de avisos", style = MaterialTheme.typography.titleMedium)
        TextButton(enabled = !busy, onClick = {
            scope.launch {
                try { refresh() }
                catch (e: CancellationException) { throw e }
                catch (_: Exception) { message = "Não foi possível atualizar os avisos." }
            }
        }) { Text("Atualizar histórico") }
        if (current.history.isEmpty()) Text("Nenhum aviso recebido neste aparelho.")
        current.history.forEach { item ->
            OutlinedCard(onClick = { onOpenJob(item.jobId) }, modifier = Modifier.fillMaxWidth()) {
                ListItem(headlineContent = { Text(when(item.status) {
                    "succeeded" -> "Etapa concluída"
                    "interrupted" -> "Produção interrompida"
                    else -> "Falha na produção"
                }) }, supportingContent = { Text("Tarefa ${item.jobId.take(8)} · ${item.occurredAt.take(19).replace('T', ' ')}") })
            }
        }
    }
    if (busy || (settings == null && message == null)) LinearProgressIndicator(Modifier.fillMaxWidth())
    message?.let { Text(it, color = MaterialTheme.colorScheme.error) }
}
