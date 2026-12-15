package com.petherson.avc

import android.net.Uri
import android.widget.VideoView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.KeyboardArrowUp
import kotlinx.coroutines.delay
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun LocalVideoPanel() {
    val context = LocalContext.current
    val resolver = context.contentResolver
    val scope = rememberCoroutineScope()
    var savedSource by rememberSaveable { mutableStateOf<String?>(null) }
    val source = savedSource?.let(Uri::parse)
    var message by remember { mutableStateOf<String?>(null) }
    var copying by remember { mutableStateOf(false) }
    val open = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri?.scheme == "content") {
            // Retain only the temporary grant in the activity; if revoked, player shows retry.
            savedSource = uri.toString()
            message = null
        }
    }
    val export = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("video/mp4")) { target ->
        val inputUri = source
        if (target != null && inputUri != null && target != inputUri) {
            copying = true
            message = null
            scope.launch {
                try {
                    withContext(Dispatchers.IO) {
                        checkNotNull(resolver.openInputStream(inputUri)).use { input ->
                            checkNotNull(resolver.openOutputStream(target, "wt")).use { output ->
                                val buffer = ByteArray(64 * 1024)
                                while (true) {
                                    kotlinx.coroutines.currentCoroutineContext().ensureActive()
                                    val count = input.read(buffer)
                                    if (count < 0) break
                                    output.write(buffer, 0, count)
                                }
                            }
                        }
                    }
                    message = "Cópia salva."
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) {
                    message = "A cópia falhou. Verifique se o destino contém um arquivo parcial."
                } finally {
                    copying = false
                }
            }
        }
    }
    SectionTitle("Vídeos no aparelho")
    SecondaryButton(
        onClick = { open.launch(arrayOf("video/mp4")) },
        enabled = !copying, modifier = Modifier.heightIn(min=48.dp)
    ) { Text("Abrir MP4") }
    source?.let { uri ->
        key(uri) { LocalVideoPlayer(uri) }
        SecondaryButton(
            onClick = { export.launch("video.mp4") },
            enabled = !copying, modifier = Modifier.heightIn(min=48.dp)
        ) { Text("Salvar cópia") }
        SecondaryButton(enabled=!copying,onClick={try{shareMp4(context,uri)}catch(_:Exception){message="Não foi possível compartilhar o vídeo."}}){Text("Compartilhar MP4")}
        TertiaryButton(enabled = !copying, onClick = {
            savedSource = null
            message = null
        }) { Text("Fechar vídeo") }
    }
    if (copying) LinearProgressIndicator(Modifier.fillMaxWidth())
    message?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
}

@Composable
internal fun LocalVideoPlayer(uri: Uri, onError: () -> Unit = {}) {
    val context=LocalContext.current
    var frames by remember(uri){mutableStateOf<List<VideoFrame>>(emptyList())}
    var position by rememberSaveable(uri.toString()){mutableIntStateOf(0)}
    var fullscreen by rememberSaveable(uri.toString()){mutableStateOf(false)}
    var seekRequest by remember(uri){mutableIntStateOf(0)}
    LaunchedEffect(uri){frames=videoFrames(context,uri)}
    if(fullscreen)Dialog(onDismissRequest={fullscreen=false},properties=DialogProperties(usePlatformDefaultWidth=false)){
        Surface(color=StudioMediaTokens.monitor,modifier=Modifier.fillMaxSize()){
            Column(Modifier.fillMaxSize().padding(12.dp),verticalArrangement=Arrangement.Center){
                Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.End){IconButton(onClick={fullscreen=false}){Icon(Icons.Default.Close,"Fechar tela cheia",tint=Color.White)}}
                PlayerMonitor(uri,position,seekRequest,{position=it},true,{},onError)
            }
        }
    }else{
        PlayerMonitor(uri,position,seekRequest,{position=it},false,{fullscreen=true},onError)
        if(frames.isNotEmpty()){
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
                SectionTitle("Sequência")
                Text("Frames do vídeo",style=MaterialTheme.typography.labelSmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(6.dp)){
                frames.forEachIndexed{index,frame->
                    val selected=position>=frame.timeMs&&(index==frames.lastIndex||position<frames[index+1].timeMs)
                    Box(Modifier.weight(1f).height(64.dp).clip(MaterialTheme.shapes.small)
                        .border(if(selected)2.dp else 0.dp,if(selected)MaterialTheme.colorScheme.primary else Color.Transparent,MaterialTheme.shapes.small)
                        .clickable(role=Role.Button,onClick={position=frame.timeMs;seekRequest++})
                        .semantics{contentDescription="Ir para "+formatVideoTime(frame.timeMs);this.selected=selected},contentAlignment=Alignment.BottomStart){
                        Image(frame.bitmap,null,Modifier.fillMaxSize(),contentScale=ContentScale.Crop)
                        Text(formatVideoTime(frame.timeMs),Modifier.padding(4.dp).background(StudioMediaTokens.timeScrim).padding(horizontal=4.dp,vertical=2.dp),
                            style=MaterialTheme.typography.labelSmall,color=Color.White)
                    }
                }
            }
        }
    }
}
private fun formatVideoTime(ms:Int):String {
    val seconds=ms.coerceAtLeast(0)/1000
    return "${seconds/60}".padStart(2,'0')+":"+"${seconds%60}".padStart(2,'0')
}
@Composable private fun PlayerMonitor(uri:Uri,position:Int,seekRequest:Int,onPosition:(Int)->Unit,fullscreen:Boolean,onFullscreen:()->Unit,onError:()->Unit){
    val owner=LocalLifecycleOwner.current
    val latestError by rememberUpdatedState(onError)
    val latestPosition by rememberUpdatedState(onPosition)
    var player by remember{mutableStateOf<VideoView?>(null)}
    var duration by remember{mutableIntStateOf(0)}
    var playing by remember{mutableStateOf(false)}
    var prepared by remember{mutableStateOf(false)}
    var failed by remember{mutableStateOf(false)}
    var retry by remember{mutableIntStateOf(0)}
    var scrubbing by remember{mutableStateOf(false)}
    var seekPosition by remember{mutableIntStateOf(0)}
    DisposableEffect(owner,player){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_STOP){player?.let{if(prepared)latestPosition(it.currentPosition.coerceAtLeast(0));it.pause()};playing=false}}
        owner.lifecycle.addObserver(observer)
        onDispose{owner.lifecycle.removeObserver(observer)}
    }
    LaunchedEffect(player,playing){
        while(playing){
            player?.let{view->if(!scrubbing)latestPosition(view.currentPosition.coerceAtLeast(0));if(!view.isPlaying)playing=false}
            delay(100)
        }
    }
    LaunchedEffect(seekRequest,prepared){
        if(prepared&&seekRequest>0)player?.seekTo(position.coerceIn(0,duration.coerceAtLeast(1)))
    }
    Box(Modifier.fillMaxWidth().height(if(fullscreen)(LocalConfiguration.current.screenHeightDp-120).coerceIn(120,620).dp else 300.dp).testTag("player-monitor").clip(MaterialTheme.shapes.small).background(StudioMediaTokens.monitor),contentAlignment=Alignment.Center){
        key(retry){ AndroidView(factory={context->VideoView(context).apply{
            setOnPreparedListener{mp->
                duration=mp.duration.coerceAtLeast(1);prepared=true;failed=false
                seekTo(position.coerceIn(1,duration));playing=false
            }
            setOnCompletionListener{playing=false;latestPosition(duration)}
            setOnErrorListener{_,_,_->playing=false;prepared=false;failed=true;latestError();true}
            setVideoURI(uri);player=this
        }},onReset=null,onRelease={it.stopPlayback()},modifier=Modifier.fillMaxSize()) }
        if(failed) Surface(color=StudioMediaTokens.monitor,modifier=Modifier.fillMaxSize()) {
            Column(Modifier.padding(12.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.Center){
                Text("Não foi possível reproduzir o vídeo.",color=Color.White,style=MaterialTheme.typography.bodyMedium)
                Spacer(Modifier.height(8.dp))
                SecondaryButton(onClick={failed=false;prepared=false;playing=false;retry++}){Text("Tentar novamente")}
            }
        } else if(!prepared) Column(horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(6.dp)){
            CircularProgressIndicator(Modifier.size(30.dp),color=MaterialTheme.colorScheme.primary)
            Text("Abrindo vídeo…",color=Color.White,style=MaterialTheme.typography.bodySmall)
        }
    }
    val shown=if(scrubbing)seekPosition else position
    val textColor=if(fullscreen)Color.White else MaterialTheme.colorScheme.onSurface
    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(4.dp)){
        SecondaryButton(onClick={
            val view=player?:return@SecondaryButton
            if(playing){view.pause();playing=false}else{if(position>=duration)view.seekTo(0);view.start();playing=true}
        },enabled=prepared,modifier=Modifier.width(48.dp),contentPadding=PaddingValues(0.dp)){
            if(playing)Text("Ⅱ",Modifier.semantics{contentDescription="Pausar"},style=MaterialTheme.typography.titleLarge) else Icon(Icons.Default.PlayArrow,"Reproduzir")
        }
        Text(formatVideoTime(shown),style=MaterialTheme.typography.labelSmall,color=textColor)
        Slider(value=shown.toFloat().coerceIn(0f,duration.coerceAtLeast(1).toFloat()),onValueChange={scrubbing=true;seekPosition=it.toInt()},
            onValueChangeFinished={player?.seekTo(seekPosition);latestPosition(seekPosition);scrubbing=false},
            valueRange=0f..duration.coerceAtLeast(1).toFloat(),enabled=prepared,modifier=Modifier.weight(1f).semantics{contentDescription="Posição do vídeo";stateDescription=formatVideoTime(shown)})
        Text(formatVideoTime(duration),style=MaterialTheme.typography.labelSmall,color=textColor)
        if(!fullscreen)IconButton(onClick=onFullscreen,enabled=prepared){
            androidx.compose.foundation.Canvas(Modifier.size(20.dp).semantics{contentDescription="Tela cheia"}){
                val stroke=2.dp.toPx();val w=size.width;val h=size.height;val a=w*.28f
                for((x,y,dx,dy) in listOf(listOf(0f,0f,a,a),listOf(w,0f,-a,a),listOf(0f,h,a,-a),listOf(w,h,-a,-a))){
                    drawLine(textColor,androidx.compose.ui.geometry.Offset(x,y),androidx.compose.ui.geometry.Offset(x+dx,y),stroke)
                    drawLine(textColor,androidx.compose.ui.geometry.Offset(x,y),androidx.compose.ui.geometry.Offset(x,y+dy),stroke)
                }
            }
        }
    }
}
