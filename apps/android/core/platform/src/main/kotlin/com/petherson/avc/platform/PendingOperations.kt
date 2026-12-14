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
class RecoveryUnavailable : Exception("Recovery lookup unavailable")
class PendingJournalFull : Exception("Pending journal full")
class PendingJournalUnreadable : Exception("Pending journal unreadable")
data class PendingOperationInfo(val key: String, val operation: String, val jobId: String?, val archived:Boolean=false, val unreadable:Boolean=false)

internal data class PendingOperation(val key: String, val operation: String, val body: String, val jobId: String? = null,
    val archived:Boolean=false, val fingerprint:String=bodyFingerprint(body)) {
    override fun toString() = "PendingOperation(redacted)"
}

private fun bodyFingerprint(body:String):String = java.security.MessageDigest.getInstance("SHA-256")
    .digest(body.toByteArray(Charsets.UTF_8)).joinToString(""){"%02x".format(it)}

/** Durable encrypted journal. No token, provider credential or unencrypted request is stored. */
internal class PendingOperations(context: Context, storageName:String="avc_pending_production_v1",
    private val alias:String="avc.native.pending.production.v1") {
    private val prefs = context.applicationContext.getSharedPreferences(storageName, Context.MODE_PRIVATE)
    private val codec = Json { ignoreUnknownKeys = false }

    private fun key(create: Boolean): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        if(!create || prefs.all.isNotEmpty())throw PendingJournalUnreadable()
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
            put("archived",value.archived); put("fingerprint",value.fingerprint)
        }.toString().toByteArray(Charsets.UTF_8)
        require(plain.size<=1_099_972)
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
        val body=requireNotNull(field("body"))
        val archived=field("archived")=="true"
        val fingerprint=field("fingerprint")?:bodyFingerprint(body)
        require(fingerprint.matches(Regex("[0-9a-f]{64}")))
        require(if(archived)body.isEmpty() else fingerprint==bodyFingerprint(body))
        return PendingOperation(requireNotNull(field("key")),requireNotNull(field("operation")),body,field("jobId"),archived,fingerprint)
            .also { check(name.endsWith(":"+it.key)) }
    }

    private fun entries(account:String)=prefs.all.entries.filter{it.key.startsWith(prefix(account))}
    private fun read(account: String): List<PendingOperation> = entries(account).map {
        try{unseal(it.key,it.value as String)}catch(_:Exception){throw PendingJournalUnreadable()}
    }
    private fun info(account:String,entry:Map.Entry<String,*>):PendingOperationInfo {
        val id=entry.key.removePrefix(prefix(account))
        // The journal slot name contains a UUID, not request content. It permits read-only reconciliation
        // even when the Android Keystore or ciphertext cannot be read.
        UUID.fromString(id)
        return try{
            val row=unseal(entry.key,entry.value as String)
            PendingOperationInfo(row.key,row.operation,row.jobId,row.archived)
        }catch(_:Exception){PendingOperationInfo(id,"unknown",null,unreadable=true)}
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
        val fingerprint=bodyFingerprint(body)
        val sameKey=records.find { it.key==normalized }
        if(sameKey!=null)check(sameKey.fingerprint==fingerprint && sameKey.operation==operation)
        val same=sameKey?:records.find { it.fingerprint==fingerprint && it.operation==operation }
        if(same!=null){
            if(!same.archived)return@synchronized same to true
            if(records.count{!it.archived}>=16)throw PendingJournalFull()
            val restored=same.copy(body=body,archived=false)
            save(account,restored)
            return@synchronized restored to true
        }
        if(records.count{!it.archived}>=16)throw PendingJournalFull()
        val record=PendingOperation(normalized,operation,body)
        save(account,record)
        record to false
    }

    fun get(account:String,key:String):PendingOperation? = synchronized(lock) {
        val name=name(account,key)
        prefs.getString(name,null)?.let { unseal(name,it) }
    }
    fun list(account:String):List<PendingOperationInfo> = synchronized(lock) {
        entries(account).map{info(account,it)}
    }
    fun archive(account:String,key:String)=synchronized(lock){
        val record=get(account,key)?:return@synchronized
        if(record.archived)return@synchronized
        if(read(account).count{it.archived}>=128)throw PendingJournalFull()
        // Keep the key and fingerprint, discard the private request body, and do not POST.
        save(account,record.copy(body="",archived=true))
    }
    // Only call after a successful authenticated lookup of this exact slot.
    fun removeRecoveredUnreadable(account:String,key:String)=synchronized(lock){
        val entry=entries(account).find{it.key==name(account,key)}?:return@synchronized
        check(info(account,entry).unreadable)
        check(prefs.edit().remove(entry.key).commit())
    }
    fun confirmed(account:String,key:String,jobId:String) = synchronized(lock) {
        val record=get(account,key) ?: return@synchronized
        val canonical=UUID.fromString(jobId).toString()
        check(record.jobId==null || record.jobId==canonical)
        save(account,record.copy(jobId=canonical))
    }
    fun acknowledge(account:String,jobId:String) = synchronized(lock) {
        val canonical=UUID.fromString(jobId).toString()
        val records=entries(account).map{info(account,it)}.filter { !it.unreadable && it.jobId==canonical }
        if(records.isNotEmpty()) {
            val edit=prefs.edit()
            records.forEach { edit.remove(name(account,it.key)) }
            check(edit.commit()) { "Pending journal acknowledgement failed" }
        }
    }

    private companion object { val lock=Any() }
}
