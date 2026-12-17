package com.petherson.avc

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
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
internal fun RenderPanel(production: ProductionRepository, renderer: RenderRepository, jobId: String,onReview:(()->Unit)?=null) {
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    var task by remember(jobId) { mutableStateOf<RenderTask?>(null) }
    var ready by remember(jobId) { mutableStateOf(false) }
    var loaded by remember(jobId) { mutableStateOf(false) }
    var deviceReady by remember(jobId) { mutableStateOf(false) }
    var localVideo by remember(jobId) { mutableStateOf<Uri?>(null) }
    var busy by remember(jobId) { mutableStateOf(false) }
    var refresh by remember(jobId) { mutableIntStateOf(0) }
    var confirm by remember(jobId) { mutableStateOf(false) }
    var startMode by remember(jobId){mutableStateOf<String?>(null)}
    var message by remember(jobId) { mutableStateOf<String?>(null) }
    var messageIsError by remember(jobId){mutableStateOf(false)}
    var queryError by remember(jobId){mutableStateOf(false)}
    val media=LocalStudioMedia.current
    var movie by remember(jobId) { mutableStateOf(media?.get(jobId)?.file) }

    DisposableEffect(jobId, movie) {
        val file = movie
        onDispose { if(media?.get(jobId)?.file!=file)file?.delete() }
    }
    LaunchedEffect(movie){movie?.let{file->videoFrames(context,Uri.fromFile(file),1).firstOrNull()?.let{media?.frame(jobId,file,it.bitmap)}}}
    LaunchedEffect(owner, jobId, refresh) {
        owner.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            do {
                try {
                    val capabilities = production.capabilities()
                    ready = capabilities.budgetUsd == 0 && capabilities.taskRecovery?.let { it.render && it.voice } == true
                    deviceReady = capabilities.budgetUsd == 0 && capabilities.taskRecovery?.deviceRender == true
                    task = if (ready) renderer.renderFor(jobId) else try { renderer.renderFor(jobId) }
                        catch (e: ApiFailure) { if (e.status in setOf(404,503)) null else throw e }
                    loaded = true
                    queryError = false
                } catch (e: CancellationException) {
                    throw e
                } catch (e: ApiFailure) {
                    ready = false; deviceReady = false
                    loaded = true; queryError = true
                } catch (_: Exception) {
                    ready = false; deviceReady = false
                    loaded = true; queryError = true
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
            catch (_: Exception) { messageIsError=true; message = "Operação sem confirmação. Atualize o estado da produção." }
            finally { busy = false }
        }
    }
    val openLocal = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri?.scheme == "content") localVideo = uri
    }
    val export = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("video/mp4")) { target ->
        val source = movie?.let(Uri::fromFile)?:localVideo
        if (target != null && source != null && target!=source) {
            busy = true
            scope.launch {
                try {
                    withContext(Dispatchers.IO) {
                        checkNotNull(context.contentResolver.openInputStream(source)).use { input ->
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
                    messageIsError=false;message = "MP4 exportado."
                } catch (e: CancellationException) { throw e }
                catch (_: Exception) { messageIsError=true;message = "A exportação falhou; verifique se o destino contém uma cópia parcial." }
                finally { busy = false }
            }
        }
    }

    val hasVideo=movie!=null || localVideo!=null
    Row(Modifier.fillMaxWidth(),verticalAlignment=androidx.compose.ui.Alignment.CenterVertically){
        SectionTitle("Prévia e exportação",Modifier.weight(1f))
        if(!hasVideo||queryError)IconButton(onClick={refresh++},enabled=!busy){Icon(Icons.Default.Refresh,"Atualizar produção")}
    }
    val footer=LocalProductionFooter.current
    val review by rememberUpdatedState(onReview)
    LaunchedEffect(footer,hasVideo,busy){
        footer?.value=if(hasVideo)ExportFooter(!busy,{export.launch("video.mp4")},if(review!=null){{review?.invoke()}}else null)else null
    }
    DisposableEffect(footer){onDispose{footer?.value=null}}
    if(!hasVideo) Surface(color=MaterialTheme.colorScheme.surfaceContainerHigh,shape=MaterialTheme.shapes.medium,modifier=Modifier.fillMaxWidth().aspectRatio(16f/9f)) {
        Column(Modifier.fillMaxSize().padding(16.dp),horizontalAlignment=androidx.compose.ui.Alignment.CenterHorizontally,verticalArrangement=Arrangement.Center) {
            FilmMark();Text(if(task?.exportable==true)"Vídeo pronto para abrir" else "Prévia do vídeo",style=MaterialTheme.typography.titleMedium)
            Text(if(task?.exportable==true)"Abra o arquivo para assistir" else "A prévia aparece após a renderização",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
    val visibleUri=movie?.let(Uri::fromFile)?:localVideo
    if(movie==null&&localVideo!=null)Text("Arquivo local escolhido · vínculo com a produção não verificado",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
    visibleUri?.let{uri->key(uri){LocalVideoPlayer(uri)}}
    if(hasVideo&&footer==null)ActionBar{
        onReview?.let{reviewAction->SecondaryButton(onClick=reviewAction,enabled=!busy){Text("Revisar cenas")}}
        PrimaryButton(onClick={export.launch("video.mp4")},enabled=!busy,modifier=Modifier.weight(1f)){Text("Exportar MP4")}
    }
    if(hasVideo)SecondaryButton(enabled=!busy,onClick={try{shareMp4(context,checkNotNull(visibleUri))}catch(_:Exception){messageIsError=true;message="Não foi possível compartilhar o vídeo."}}){Text("Compartilhar MP4")}
    val current = task
    if(queryError)Text("Não foi possível consultar o servidor. Atualize a produção; os dados exibidos podem estar desatualizados.",color=MaterialTheme.colorScheme.error)
    if (!loaded) { Text("Consultando produção…",style=MaterialTheme.typography.bodySmall);LinearProgressIndicator(Modifier.fillMaxWidth()) }
    else if (current == null) {
        if (!ready && !deviceReady && !queryError) Text("Geração de vídeo temporariamente indisponível. Você pode criar, editar e salvar seus projetos, revisar cenas e abrir um MP4 existente.")
        SecondaryButton(enabled = !busy, onClick = { openLocal.launch(arrayOf("video/mp4")) },
            modifier = Modifier.fillMaxWidth()) { Text("Abrir MP4 salvo no aparelho") }
        if(localVideo!=null)TertiaryButton(onClick = { localVideo = null }) { Text("Fechar reprodução") }
        if (ready&&!deviceReady) PrimaryButton(enabled = !busy,onClick={startMode="server"},modifier=Modifier.fillMaxWidth()){Text("Produzir vídeo no servidor")}
        if (ready&&deviceReady) SecondaryButton(enabled = !busy,onClick={startMode="server"},modifier=Modifier.fillMaxWidth()){Text("Produzir vídeo no servidor")}
    } else {
        Text(when (current.state) {
            "queued" -> "Na fila de produção"
            "running" -> when(current.phase) {
                "preparing" -> "Preparando a produção"
                "voice" -> "Sintetizando voz"
                "render_preparation" -> "Preparando cenas"
                "rendering" -> "Renderizando frames"
                "encoding" -> "Finalizando codificação"
                "validation" -> "Validando MP4 e áudio"
                else -> "Processando produção"
            }
            "cancel_requested" -> "Cancelamento solicitado"
            "completed" -> "MP4 finalizado"
            "failed" -> "Produção falhou"
            "interrupted" -> "Produção interrompida"
            "cancelled" -> "Produção cancelada"
            else -> "Estado desconhecido"
        })
        if (current.active) {
            val fraction=current.frameFraction
            if(fraction!=null){
                Text("${current.processedFrames} de ${current.plannedFrames} frames processados",style=MaterialTheme.typography.labelLarge)
                LinearProgressIndicator(progress={fraction},modifier=Modifier.fillMaxWidth())
            }else{
                LinearProgressIndicator(Modifier.fillMaxWidth())
                if(current.plannedFrames>0 && current.processedFrames==current.plannedFrames)
                    Text("Frames processados; arquivo ainda não validado.",style=MaterialTheme.typography.bodySmall)
            }
            if(current.frames>0)Text("${current.frames} frames codificados e contados",style=MaterialTheme.typography.bodySmall)
            current.elapsedSeconds?.takeIf{it>=0}?.let{elapsed->
                Text("Tempo de processamento: ${elapsed/60} min ${elapsed%60} s"+if(queryError)" (última consulta)" else "",style=MaterialTheme.typography.bodySmall)
            }
            Text("Você pode voltar ao Estúdio e abrir esta produção depois. O processamento continua no servidor.",style=MaterialTheme.typography.bodySmall)
            if (current.state != "cancel_requested")
                DestructiveButton(enabled = !busy, onClick = { confirm = true },
                    modifier = Modifier.fillMaxWidth()) { Text("Cancelar produção") }
        }
        if (current.state in setOf("failed","interrupted") && current.attempts < 2) {
            SecondaryButton(enabled = ready && !busy, onClick = { act { renderer.retryRender(current.id) } },
                modifier = Modifier.fillMaxWidth()) { Text("Retomar produção") }
        }
        if (current.exportable && movie == null) {
            PrimaryButton(enabled = !busy, modifier = Modifier.fillMaxWidth(), onClick = {
                busy = true
                message = null
                scope.launch {
                    var temporary:File?=null
                    var accepted = false
                    try {
                        val file=withContext(Dispatchers.IO){File.createTempFile("avc-preview-", ".mp4", File(context.cacheDir,"avc-preview").apply{mkdirs()})}
                        temporary=file
                        renderer.downloadRender(current, file)
                        media?.retain(jobId,file)
                        movie = file
                        accepted = true
                    } catch (e: CancellationException) { throw e }
                    catch (_: Exception) { messageIsError=true;message = "Não foi possível baixar e verificar o MP4." }
                    finally { if (!accepted) temporary?.delete(); busy = false }
                }
            }) { Text("Baixar e reproduzir MP4") }
        }
        if (confirm) AlertDialog(onDismissRequest = { confirm = false },
            title = { Text("Cancelar produção?") },
            text = { Text("O processamento será interrompido no servidor. O roteiro e as cenas permanecem salvos; o trabalho já realizado não será recuperado.") },
            confirmButton = { TertiaryButton(onClick = {
                confirm = false
                act { renderer.cancelRender(current.id) }
            }) { Text("Cancelar") } },
            dismissButton = { TertiaryButton(onClick = { confirm = false }) { Text("Manter") } })
    }
    val canUseDevice=canOfferDeviceRender(deviceReady && !queryError,current?.state,current?.active==true,current?.exportable==true)
    if (canUseDevice && renderer is DeviceRenderRepository) {
            if(current!=null)Text("A produção anterior não foi concluída. Você pode gerar o storyboard salvo no celular.",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
            Text("Produção no aparelho", style = MaterialTheme.typography.titleMedium)
            Text("Gere voz e cenas no celular. Mantenha o navegador em primeiro plano e a tela ligada até concluir.", style = MaterialTheme.typography.bodyMedium)
            PrimaryButton(enabled = !busy, modifier = Modifier.fillMaxWidth(), onClick = {startMode="device"}) { Text("Produzir vídeo no aparelho") }
            Text("Seu storyboard permanece salvo se a produção for interrompida.", style = MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
        }
    if(current!=null && !current.active && !current.exportable && movie==null){
        SecondaryButton(enabled=!busy,onClick={openLocal.launch(arrayOf("video/mp4"))},modifier=Modifier.fillMaxWidth()){Text("Abrir MP4 salvo no aparelho")}
        if(localVideo!=null)TertiaryButton(onClick={localVideo=null}){Text("Fechar reprodução")}
    }
        val mode=startMode
        if(mode!=null)AlertDialog(onDismissRequest={startMode=null},title={Text("Produzir storyboard revisado?")},text={Text(if(mode=="device")"A voz e as cenas serão processadas no aparelho, sem nova chamada ao provedor de IA. A estimativa de tempo e bateria está indisponível. Mantenha a tela ligada; se interromper, o storyboard será preservado, mas o vídeo precisará recomeçar." else "O servidor produzirá o MP4 a partir das cenas salvas. Não há nova chamada ao provedor de IA. A estimativa de tempo está indisponível; o roteiro e as cenas permanecem salvos.")},confirmButton={PrimaryButton(enabled=!busy && (if(mode=="server")ready&&current==null&&!queryError else canUseDevice&&renderer is DeviceRenderRepository),onClick={
            startMode=null
            if(mode=="server"){if(ready&&current==null&&!queryError)act{renderer.submitRender(jobId)}}else if(canUseDevice&&renderer is DeviceRenderRepository){
                busy = true
                message = null
                scope.launch {
                    try {
                        val grant = renderer.deviceRenderGrant(jobId)
                        require(grant.ticket.matches(Regex("[A-Za-z0-9_-]{43}")))
                        val link = Uri.parse("https://137-131-243-114.sslip.io/avc-render/atelier/device.html#ticket=" + grant.ticket)
                        context.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, link))
                    } catch (e: CancellationException) { throw e }
                    catch (_: Exception) { messageIsError=true;message = "Não foi possível abrir a produção. Tente novamente." }
                    finally { busy = false }
                }
            }
        }){Text("Confirmar produção")}},dismissButton={TertiaryButton(onClick={startMode=null;onReview?.invoke()}){Text("Revisar cenas")}})
    if (busy) { Text("Processando solicitação…",style=MaterialTheme.typography.bodySmall);LinearProgressIndicator(Modifier.fillMaxWidth()) }
    message?.let { Text(it, color = if(messageIsError)MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface) }
}
