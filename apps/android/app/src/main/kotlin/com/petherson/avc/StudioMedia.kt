package com.petherson.avc

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import androidx.compose.runtime.*
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext

internal data class VideoFrame(val timeMs:Int,val bitmap:ImageBitmap)
internal data class StudioMedia(val file:File,val frame:ImageBitmap?=null)
internal class StudioMediaCache {
    private val entries=mutableStateMapOf<String,StudioMedia>()
    operator fun get(jobId:String):StudioMedia?=entries[jobId]?.takeIf{it.file.isFile}
    fun retain(jobId:String,file:File) {
        entries.remove(jobId)?.file?.takeIf{it!=file}?.delete()
        // Keep at most one other verified preview within this signed-in workspace.
        while(entries.size>=2){val key=entries.keys.first();entries.remove(key)?.file?.delete()}
        entries[jobId]=StudioMedia(file)
    }
    fun frame(jobId:String,file:File,bitmap:ImageBitmap) {
        val existing=entries[jobId]
        if(existing?.file==file)entries[jobId]=existing.copy(frame=bitmap)
    }
    fun clear(){entries.values.forEach{it.file.delete()};entries.clear()}
}
internal val LocalStudioMedia=staticCompositionLocalOf<StudioMediaCache?>{null}
internal suspend fun videoFrames(context:Context,uri:Uri,count:Int=3):List<VideoFrame> = withContext(Dispatchers.IO) {
    val retriever=MediaMetadataRetriever()
    try {
        if(uri.scheme=="file")retriever.setDataSource(requireNotNull(uri.path)) else retriever.setDataSource(context,uri)
        val duration=retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()?.coerceIn(1,90_000)?:return@withContext emptyList()
        val samples=count.coerceIn(1,3)
        if(android.os.Build.VERSION.SDK_INT==26){
            val width=retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toLongOrNull()?:return@withContext emptyList()
            val height=retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toLongOrNull()?:return@withContext emptyList()
            if(width !in 1..1920 || height !in 1..1920 || width*height>1920L*1080)return@withContext emptyList()
        }
        (0 until samples).mapNotNull { index->
            kotlinx.coroutines.currentCoroutineContext().ensureActive()
            val time=(duration*index/samples).toInt()
            val bmp=if(android.os.Build.VERSION.SDK_INT>=27)retriever.getScaledFrameAtTime(time*1000L,MediaMetadataRetriever.OPTION_CLOSEST,192,192)
                else retriever.getFrameAtTime(time*1000L,MediaMetadataRetriever.OPTION_CLOSEST)?.let{raw->
                    val ratio=192f/maxOf(raw.width,raw.height)
                    android.graphics.Bitmap.createScaledBitmap(raw,(raw.width*ratio).toInt().coerceAtLeast(1),(raw.height*ratio).toInt().coerceAtLeast(1),true).also{if(it!==raw)raw.recycle()}
                }
            bmp?.let{VideoFrame(time,it.asImageBitmap())}
        }
    } catch(e:kotlinx.coroutines.CancellationException){throw e}
    catch(_:Exception){emptyList()}
    finally{runCatching{retriever.release()}}
}
