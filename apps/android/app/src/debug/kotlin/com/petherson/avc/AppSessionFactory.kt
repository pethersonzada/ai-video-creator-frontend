package com.petherson.avc
import android.app.Application
import com.petherson.avc.platform.IsolatedApi
import com.petherson.avc.platform.NativeApi
import com.petherson.avc.platform.SessionVault
import com.petherson.avc.platform.Sessions
import java.io.File

/** Debug only: CI injects a local CA into the private nativepreview package. */
internal object AppSessionFactory {
    fun isolated(application:Application):Boolean {
        val cert=File(application.filesDir,"ci-ca.pem")
        val invite=File(application.filesDir,"ci-invite")
        if(!cert.exists()&&!invite.exists())return false
        check(application.packageName=="com.petherson.avc.nativepreview" && cert.isFile && invite.isFile)
        return true
    }
    fun create(application:Application):Sessions {
        val vault=SessionVault(application)
        return if(isolated(application))Sessions(vault,IsolatedApi.factory(File(application.filesDir,"ci-ca.pem").inputStream(),application))
        else Sessions(vault){token->NativeApi(token,application)}
    }
}
