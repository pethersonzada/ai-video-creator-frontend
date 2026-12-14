package com.petherson.avc

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.petherson.avc.contracts.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

@Composable
internal fun ProviderTestPanel(api: ProviderTestRepository, provider: ProviderState) {
    val production = api as? ProductionRepository ?: return
    val scope = rememberCoroutineScope()
    var selected by rememberSaveable(provider.id) { mutableStateOf(provider.models.firstOrNull().orEmpty()) }
    var requestKey by rememberSaveable(provider.id, selected) { mutableStateOf<String?>(null) }
    var jobId by rememberSaveable(provider.id, selected) { mutableStateOf<String?>(null) }
    var task by remember(provider.id, selected) { mutableStateOf<JobSnapshot?>(null) }
    var busy by remember { mutableStateOf(false) }
    var confirm by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(jobId) {
        val id = jobId ?: return@LaunchedEffect
        while (true) {
            try {
                val next = production.job(id)
                task = next
                error = null
                if (next.terminal) break
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { error = "Sem conexão. O teste continua no servidor." }
            delay(5000)
        }
    }
    Text("Validação da credencial", style = MaterialTheme.typography.titleMedium)
    provider.models.forEach { model ->
        SelectionChip(selected = selected == model, enabled = !busy && (jobId == null || task?.terminal == true),
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp), label = { Text(model) },
            onClick = { selected = model })
    }
    SecondaryButton(enabled = !busy && selected in provider.models && (jobId == null || task?.terminal == true),
        modifier = Modifier.fillMaxWidth(), onClick = { confirm = true }) { Text("Testar modelo gratuito") }
    if (confirm) AlertDialog(onDismissRequest = { confirm = false },
        title = { Text("Validar modelo?") },
        text = { Text("Uma solicitação será enviada ao modelo selecionado, dentro dos limites gratuitos da sua conta.") },
        confirmButton = { TertiaryButton(onClick = {
            confirm = false
            busy = true
            error = null
            val key = requestKey ?: SubmissionKeys.newOutline().also { requestKey = it }
            scope.launch {
                try {
                    val submitted = api.testProvider(provider.id, selected, key)
                    task = submitted
                    jobId = submitted.id
                    requestKey = null
                } catch (e: CancellationException) { throw e }
                catch (_: Exception) { error = "Envio sem confirmação. Tente novamente com a mesma seleção." }
                finally { busy = false }
            }
        }) { Text("Testar") } },
        dismissButton = { TertiaryButton(onClick = { confirm = false }) { Text("Voltar") } })
    val current = task
    if (busy || (jobId != null && current?.terminal != true)) LinearProgressIndicator(Modifier.fillMaxWidth())
    if (current?.terminal == true) {
        val entry = (current.result?.get("results") as? JsonArray)?.firstOrNull() as? JsonObject
        val valid = (entry?.get("valid") as? JsonPrimitive)?.content == "true"
        val code = (entry?.get("error") as? JsonPrimitive)?.content ?: current.errorCode
        Text(if (valid) "Credencial e modelo responderam corretamente."
            else "Teste não aprovado" + (code?.let { ": " + it.take(80) } ?: "."))
    }
    error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
}
