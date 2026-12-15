package com.petherson.avc.contracts

import java.util.UUID

/** A stable operation key contains only a server-generated job ID and an operation discriminator. */
object SubmissionKeys {
    fun episode(jobId: String, index: Int): String {
        require(index in 0..7)
        return stable("episode", jobId, index.toString())
    }

    fun editedEpisode(jobId:String,index:Int,script:String):String {
        require(index in 0..7&&script.length in 3..3500)
        val digest=java.security.MessageDigest.getInstance("SHA-256").digest(script.toByteArray(Charsets.UTF_8)).joinToString(""){"%02x".format(it)}
        return stable("edited-episode",jobId,"$index:$digest")
    }
    fun scene(jobId:String,index:Int,brief:String):String {
        require(index in 0..31 && brief.length<=500)
        val digest=java.security.MessageDigest.getInstance("SHA-256").digest(brief.trim().toByteArray(Charsets.UTF_8)).joinToString(""){"%02x".format(it)}
        return stable("scene",jobId,"$index:$digest")
    }

    fun resume(jobId: String): String = stable("resume", jobId)

    private fun stable(operation: String, jobId: String, suffix: String = ""): String =
        UUID.nameUUIDFromBytes("avc:v1:$operation:${UUID.fromString(jobId)}:$suffix".toByteArray(Charsets.UTF_8)).toString()

    fun newOutline(): String = UUID.randomUUID().toString()

    fun canRegenerate(status:String,stage:String?):Boolean =
        status in setOf("failed","interrupted","cancelled") && stage in setOf("idea","outline","episode","scene")

    fun canResume(status: String, errorCode: String?, attempt: Int): Boolean =
        attempt < 2 && (status == "interrupted" || (status == "failed" && errorCode in setOf(
            "provider_timeout", "network", "upstream", "upstream_deadline", "incomplete_output",
            "invalid_provider_response", "production_contract_invalid", "invalid_storyboard", "job_deadline", "queue_deadline"
        )))
}
