package com.petherson.avc.platform

import android.content.Context
import java.security.KeyStore

/** Debug-only helper; uses a separate test journal and key, never a real user's records. */
object JournalRegressionAccess {
    private const val prefsName="avc_test_pending_v2"
    private const val alias="avc.test.pending.v2"
    private fun store(context:Context)=PendingOperations(context,prefsName,alias)
    fun reset(context:Context) {
        check(context.getSharedPreferences(prefsName,0).edit().clear().commit())
        KeyStore.getInstance("AndroidKeyStore").apply{load(null);deleteEntry(alias)}
    }
    fun reserve(context:Context,account:String,key:String,body:String):Pair<PendingOperationInfo,Boolean>{
        val (r,existing)=store(context).reserve(account,"outline",key,body)
        return PendingOperationInfo(r.key,r.operation,r.jobId,r.archived) to existing
    }
    fun list(context:Context,account:String)=store(context).list(account)
    fun archive(context:Context,account:String,key:String)=store(context).archive(account,key)
    fun containsPrivateBody(context:Context,account:String,key:String)=!store(context).get(account,key)!!.body.isEmpty()
    fun confirmed(context:Context,account:String,key:String,job:String)=store(context).confirmed(account,key,job)
    fun acknowledge(context:Context,account:String,job:String)=store(context).acknowledge(account,job)
    fun corrupt(context:Context,account:String,key:String) {
        check(context.getSharedPreferences(prefsName,0).edit().putString("$account:$key","invalid-fixture").commit())
    }
    fun deleteKey(){KeyStore.getInstance("AndroidKeyStore").apply{load(null);deleteEntry(alias)}}
    fun keyExists()=KeyStore.getInstance("AndroidKeyStore").apply{load(null)}.containsAlias(alias)
    fun plaintextPresent(context:Context,text:String)=context.getSharedPreferences(prefsName,0).all.values.any{it.toString().contains(text)}
}
