package com.petherson.avc

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import java.io.File

internal fun videoShareIntent(context:Context,source:Uri):Intent{
    val uri=when(source.scheme){
        "content"->source
        "file"->{
            val root=File(context.cacheDir,"avc-preview").canonicalFile
            val file=File(requireNotNull(source.path)).canonicalFile
            require(file.parentFile==root&&file.isFile&&file.extension=="mp4")
            FileProvider.getUriForFile(context,context.packageName+".media",file)
        }
        else->error("unsupported source")
    }
    return Intent(Intent.ACTION_SEND).apply{
        type="video/mp4";putExtra(Intent.EXTRA_STREAM,uri)
        clipData=ClipData.newUri(context.contentResolver,"MP4",uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
}
internal fun shareMp4(context:Context,source:Uri){
    context.startActivity(Intent.createChooser(videoShareIntent(context,source),"Compartilhar vídeo"))
}
