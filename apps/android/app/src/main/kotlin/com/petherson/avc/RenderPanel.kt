package com.petherson.avc

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.petherson.avc.contracts.*
import com.petherson.avc.platform.ApiFailure
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun RenderPanel(production: ProductionRepository, renderer: RenderRepository, jobId: String) {
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    var task by remember(jobId) { mutableStateOf<RenderTask?>(null) }
    var ready by remember(jobId) { mutableStateOf(false) }
    var loaded by remember(jobId) { mutableStateOf(false) }
    var busy by remember(jobId) { mutableStateOf(false) }
    var refresh by remember(jobId) { mutableIntStateOf(0) }
    var confirm by remember(jobId) { mutableStateOf(false) }
    var message by remember(jobId) { mutableStateOf<String?>(null) }
    var movie by remember(jobId) { mutableStateOf<File?>(null) }

    DisposableEffect(jobId, movie) {
        val file = movie
        onDispose { file?.delete() }
    }
    LaunchedEffect(owner, jobId, refresh) {
        owner.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            do {
                try {
                    val capabilities = production.capabilities()
                    ready = capabilities.budgetUsd == 0 && capabilities.taskRecovery?.let { it.render && it.voice } == true
                    task = renderer.renderFor(jobId)
                    loaded = true
                } catch (e: CancellationException) {
                    throw e
                } catch (e: ApiFailure) {
                    ready = false
                    loaded = true
                    if (e.status !in setOf(404,503)) message = "Não foi possível consultar a produção."
                } catch (_: Exception) {
                    ready = false
                    loaded = true
                    message = "Conexão indisponível. A tarefa continua no servidor."
                }
                if (task?.active == true) delay(5000)
            } while (task?.active == true)
        }
    }
    fun act(block: suspend () -> RenderTask) {
        if (busy) return
        busy = true
        message = null
        scope.launch {
            try { task = block(); refresh++ }
            catch (e: CancellationException) { throw e }
            catch (_: Exception) { message = "Operação sem confirmação. Atualize o estado da produção." }
            finally { busy = false }
        }
    }
    val export = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("video/mp4")) { target ->
        val source = movie
        if (target != null && source != null) {
            busy = true
            scope.launch {
                try {
                    withContext(Dispatchers.IO) {
                        source.inputStream().use { input ->
                            checkNotNull(context.contentResolver.openOutputStream(target,"wt")).use { output ->
                                val buffer = ByteArray(65536)
                                while (true) {
                                    kotlinx.coroutines.currentCoroutineContext().ensureActive()
                                    val n = input.read(buffer)
                                    if (n < 0) break
                                    output.write(buffer,0,n)
                                }
                            }
                        }
                    }
                    message = "MP4 exportado."
                } catch (e: CancellationException) { throw e }
                catch (_: Exception) { message = "A exportação falhou; verifique se o destino contém uma cópia parcial." }
                finally { busy = false }
            }
        }
    }

    Text("Produção audiovisual", style = MaterialTheme.typography.titleLarge)
    Text("Narração original, animação e exportação em 720p.", style = MaterialTheme.typography.bodyMedium)
    val current = task
    if (!loaded) LinearProgressIndicator(Modifier.fillMaxWidth())
    else if (current == null) {
        if (!ready) Text("Executor gratuito indisponível. O storyboard permanece salvo.")
        Button(enabled = ready && !busy, onClick = { act { renderer.submitRender(jobId) } },
            modifier = Modifier.fillMaxWidth()) { Text("Produzir vídeo") }
    } else {
        Text(when (current.state) {
            "queued" -> "Na fila de produção"
            "running" -> "Sintetizando e renderizando"
            "cancel_requested" -> "Cancelamento solicitado"
            "completed" -> "MP4 finalizado"
            "failed" -> "Produção falhou"
            "interrupted" -> "Produção interrompida"
            "cancelled" -> "Produção cancelada"
            else -> "Estado desconhecido"
        })
        if (current.active) {
            if (current.total > 0) LinearProgressIndicator(
                progress = { (current.frames.toFloat()/current.total).coerceIn(0f,1f) },
                modifier = Modifier.fillMaxWidth())
            else LinearProgressIndicator(Modifier.fillMaxWidth())
            if (current.state != "cancel_requested")
                OutlinedButton(enabled = !busy, onClick = { confirm = true },
                    modifier = Modifier.fillMaxWidth()) { Text("Cancelar produção") }
        }
        if (current.state in setOf("failed","interrupted") && current.attempts < 2) {
            OutlinedButton(enabled = ready && !busy, onClick = { act { renderer.retryRender(current.id) } },
                modifier = Modifier.fillMaxWidth()) { Text("Retomar produção") }
        }
        if (current.exportable && movie == null) {
            Button(enabled = !busy, modifier = Modifier.fillMaxWidth(), onClick = {
                busy = true
                message = null
                scope.launch {
                    val temporary = File.createTempFile("avc-preview-", ".mp4", context.cacheDir)
                    var accepted = false
                    try {
                        renderer.downloadRender(current, temporary)
                        movie = temporary
                        accepted = true
                    } catch (e: CancellationException) { throw e }
                    catch (_: Exception) { message = "Não foi possível baixar e verificar o MP4." }
                    finally { if (!accepted) temporary.delete(); busy = false }
                }
            }) { Text("Baixar e reproduzir MP4") }
        }
        movie?.let { file ->
            key(file) { LocalVideoPlayer(Uri.fromFile(file)) { message = "Falha na reprodução do MP4." } }
            Button(enabled = !busy, onClick = { export.launch("video.mp4") },
                modifier = Modifier.fillMaxWidth()) { Text("Exportar MP4") }
        }
        if (confirm) AlertDialog(onDismissRequest = { confirm = false },
            title = { Text("Cancelar produção?") },
            text = { Text("O processamento será interrompido no servidor.") },
            confirmButton = { TextButton(onClick = {
                confirm = false
                act { renderer.cancelRender(current.id) }
            }) { Text("Cancelar") } },
            dismissButton = { TextButton(onClick = { confirm = false }) { Text("Manter") } })
    }
    TextButton(enabled = !busy, onClick = { refresh++ }) { Text("Atualizar produção") }
    if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    message?.let { Text(it, color = MaterialTheme.colorScheme.error) }
}
