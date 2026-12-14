package com.petherson.avc

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import com.petherson.avc.contracts.ProductionRepository
import kotlinx.coroutines.CancellationException

@Composable
internal fun ProjectList(api: ProductionRepository) {
    RemoteList(emptyMessage = "Nenhum projeto salvo.", load = api::projects) { project ->
        ListItem(headlineContent = { Text(project.title) })
        HorizontalDivider()
    }
}

@Composable
internal fun JobList(api: ProductionRepository) {
    RemoteList(emptyMessage = "Nenhuma tarefa de produção.", load = api::jobs) { job ->
        val phase = when (job.status) {
            "queued" -> "Na fila"
            "running" -> "Em andamento"
            "cancel_requested" -> "Cancelamento solicitado"
            "succeeded" -> "Concluída"
            "failed" -> "Falhou"
            "cancelled" -> "Cancelada"
            "interrupted" -> "Interrompida"
            else -> "Estado ainda não reconhecido"
        }
        ListItem(
            headlineContent = { Text(phase) },
            supportingContent = { Text("${job.model ?: job.provider} · ${job.id.take(8)}") }
        )
        HorizontalDivider()
    }
}

@Composable
internal fun ProviderList(api: ProductionRepository) {
    RemoteList(emptyMessage = "Nenhum provedor disponível.", load = { api.providers().providers }) { provider ->
        val title = when (provider.id) {
            "groq" -> "Groq"
            "openrouter" -> "OpenRouter"
            "cerebras" -> "Cerebras"
            else -> provider.id
        }
        ListItem(
            headlineContent = { Text(title) },
            supportingContent = {
                Column {
                    Text(when {
                        provider.enabled && provider.configured -> "Ativo"
                        provider.configured -> "Configurado"
                        else -> "Sem configuração"
                    })
                    provider.models.forEach { Text(it) }
                    provider.rpd?.let { Text("Limite diário: $it chamadas") }
                }
            }
        )
        HorizontalDivider()
    }
}

@Composable
private fun <T> RemoteList(
    emptyMessage: String,
    load: suspend () -> List<T>,
    row: @Composable (T) -> Unit
) {
    var attempt by remember { mutableIntStateOf(0) }
    val latestLoad by rememberUpdatedState(load)
    var result by remember { mutableStateOf<Result<List<T>>?>(null) }
    LaunchedEffect(attempt) {
        result = null
        try { result = Result.success(latestLoad()) }
        catch (e: CancellationException) { throw e }
        catch (e: Exception) { result = Result.failure(e) }
    }
    val current = result
    if (current?.isSuccess == true) {
        TextButton(onClick = { attempt++ }) { Text("Atualizar lista") }
    }
    when {
        current == null -> CircularProgressIndicator()
        current.isFailure -> {
            Text("Falha ao carregar. Confira a conexão e a sessão.")
            OutlinedButton(onClick = { attempt++ }, modifier = Modifier.fillMaxWidth()) {
                Text("Tentar novamente")
            }
        }
        else -> current.getOrThrow().let { items ->
            if (items.isEmpty()) Text(emptyMessage) else items.forEach { row(it) }
        }
    }
}
