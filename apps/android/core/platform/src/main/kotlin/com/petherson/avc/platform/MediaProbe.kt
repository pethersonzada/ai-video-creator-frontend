package com.petherson.avc.platform
import android.media.MediaCodecList
import com.petherson.avc.contracts.*
class MediaProbe : MediaEngine {
    override fun capabilities(): EngineCapabilities {
        val codecs = MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos.filter { it.isEncoder }
        fun has(type: String) = codecs.any { it.supportedTypes.any { t -> t.equals(type, true) } }
        return EngineCapabilities(ExecutionLocation.UNAVAILABLE, has("video/avc"), has("audio/mp4a-latm"),
            "Encoders listados; pipeline de composição, voz e MediaMuxer ainda não integrado.")
    }
}
