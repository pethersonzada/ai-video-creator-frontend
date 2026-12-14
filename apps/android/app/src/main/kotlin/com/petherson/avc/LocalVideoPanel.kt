package com.petherson.avc

import android.net.Uri
import android.widget.MediaController
import android.widget.VideoView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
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
        key(uri) { LocalVideoPlayer(uri, onError = { message = "Não foi possível reproduzir este arquivo." }) }
        SecondaryButton(
            onClick = { export.launch("video.mp4") },
            enabled = !copying, modifier = Modifier.heightIn(min=48.dp)
        ) { Text("Salvar cópia") }
        TertiaryButton(enabled = !copying, onClick = {
            savedSource = null
            message = null
        }) { Text("Fechar vídeo") }
    }
    if (copying) LinearProgressIndicator(Modifier.fillMaxWidth())
    message?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
}

@Composable
internal fun LocalVideoPlayer(uri: Uri, onError: () -> Unit) {
    val owner = LocalLifecycleOwner.current
    val errorHandler by rememberUpdatedState(onError)
    var player by remember { mutableStateOf<VideoView?>(null) }
    DisposableEffect(owner, player) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP) player?.pause()
        }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer) }
    }
    AndroidView(
        factory = { context ->
            VideoView(context).apply {
                val controller = MediaController(context)
                controller.setAnchorView(this)
                setMediaController(controller)
                setOnErrorListener { _, _, _ -> errorHandler(); true }
                setVideoURI(uri)
                player = this
            }
        },
        onReset = null,
        onRelease = { view -> view.stopPlayback() },
        modifier = Modifier.fillMaxWidth().heightIn(min=220.dp,max=420.dp).aspectRatio(16f/9f)
    )
}
