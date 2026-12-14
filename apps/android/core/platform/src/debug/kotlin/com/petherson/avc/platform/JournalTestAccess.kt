package com.petherson.avc.platform

import android.content.Context

/** Debug-only entry point for process-death instrumentation, absent from release. */
object JournalTestAccess {
    fun reserve(context:Context,account:String,key:String,body:String):PendingOperationInfo {
        val result=PendingOperations(context).reserve(account,"outline",key,body).first
        return PendingOperationInfo(result.key,result.operation,result.jobId)
    }
    fun list(context:Context,account:String)=PendingOperations(context).list(account)
    fun confirmed(context:Context,account:String,key:String,job:String)=PendingOperations(context).confirmed(account,key,job)
    fun acknowledge(context:Context,account:String,job:String)=PendingOperations(context).acknowledge(account,job)
}
