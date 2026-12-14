package com.petherson.avc.platform

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.security.KeyStore
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class PendingConfirmation : Exception("Production confirmation pending")
data class PendingOperationInfo(val key: String, val operation: String, val jobId: String?)

internal data class PendingOperation(val key: String, val operation: String, val body: String, val jobId: String? = null) {
    override fun toString() = "PendingOperation(redacted)"
}

/** Durable encrypted journal. No token, provider credential or unencrypted request is stored. */
internal class PendingOperations(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("avc_pending_production_v1", Context.MODE_PRIVATE)
    private val alias = "avc.native.pending.production.v1"
    private val codec = Json { ignoreUnknownKeys = false }

    private fun key(create: Boolean): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        check(create) { "Pending journal key unavailable" }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }

    private fun prefix(account: String) = UUID.fromString(account).toString() + ":"
    private fun name(account: String, id: String) = prefix(account) + UUID.fromString(id).toString()
    private fun seal(name: String, value: PendingOperation): String {
        val plain = buildJsonObject {
            put("key",value.key); put("operation",value.operation); put("body",value.body)
            value.jobId?.let { put("jobId",it) }
        }.toString().toByteArray(Charsets.UTF_8)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE,key(true))
        cipher.updateAAD(name.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(cipher.iv+cipher.doFinal(plain),Base64.NO_WRAP)
    }
    private fun unseal(name: String, sealed: String): PendingOperation {
        val bytes=Base64.decode(sealed,Base64.NO_WRAP)
        require(bytes.size in 29..1_100_000)
        val cipher=Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE,key(false),GCMParameterSpec(128,bytes.copyOfRange(0,12)))
        cipher.updateAAD(name.toByteArray(Charsets.UTF_8))
        val obj=codec.decodeFromString<JsonObject>(String(cipher.doFinal(bytes.copyOfRange(12,bytes.size)),Charsets.UTF_8))
        fun field(k:String)=(obj[k] as? JsonPrimitive)?.content
        return PendingOperation(requireNotNull(field("key")),requireNotNull(field("operation")),requireNotNull(field("body")),field("jobId"))
            .also { check(name.endsWith(":"+it.key)) }
    }

    private fun read(account: String): List<PendingOperation> = prefs.all.entries.filter { it.key.startsWith(prefix(account)) }.map {
        unseal(it.key,it.value as String)
    }
    private fun save(account:String,record:PendingOperation) {
        val name=name(account,record.key)
        check(prefs.edit().putString(name,seal(name,record)).commit()) { "Pending journal write failed" }
    }

    /** Same body reuses the original pending key, including a draft recreated after process death. */
    fun reserve(account: String, operation: String, requestedKey: String, body: String): Pair<PendingOperation,Boolean> = synchronized(lock) {
        require(operation in setOf("outline","episode","scene","idea"))
        require(body.toByteArray(Charsets.UTF_8).size<=512*1024)
        val records=read(account)
        val normalized=UUID.fromString(requestedKey).toString()
        val sameKey=records.find { it.key==normalized }
        if(sameKey!=null) {
            check(sameKey.body==body && sameKey.operation==operation)
            return@synchronized sameKey to true
        }
        records.find { it.body==body && it.operation==operation }?.let { return@synchronized it to true }
        check(records.size<16) { "Pending journal full" }
        val record=PendingOperation(normalized,operation,body)
        save(account,record)
        record to false
    }

    fun get(account:String,key:String):PendingOperation? = synchronized(lock) {
        val name=name(account,key)
        prefs.getString(name,null)?.let { unseal(name,it) }
    }
    fun list(account:String):List<PendingOperationInfo> = synchronized(lock) {
        read(account).map { PendingOperationInfo(it.key,it.operation,it.jobId) }
    }
    fun confirmed(account:String,key:String,jobId:String) = synchronized(lock) {
        val record=get(account,key) ?: return@synchronized
        val canonical=UUID.fromString(jobId).toString()
        check(record.jobId==null || record.jobId==canonical)
        save(account,record.copy(jobId=canonical))
    }
    fun acknowledge(account:String,jobId:String) = synchronized(lock) {
        val canonical=UUID.fromString(jobId).toString()
        val records=read(account).filter { it.jobId==canonical }
        if(records.isNotEmpty()) {
            val edit=prefs.edit()
            records.forEach { edit.remove(name(account,it.key)) }
            check(edit.commit()) { "Pending journal acknowledgement failed" }
        }
    }

    private companion object { val lock=Any() }
}
