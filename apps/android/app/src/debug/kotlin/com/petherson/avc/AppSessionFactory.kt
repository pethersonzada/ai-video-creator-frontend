package com.petherson.avc
import android.app.Application
import com.petherson.avc.platform.IsolatedApi
import com.petherson.avc.platform.SessionVault
import com.petherson.avc.platform.Sessions
import java.io.File

/** Debug only: CI injects a local CA into the private nativepreview package. */
internal object AppSessionFactory {
    fun previewReady(application:Application):Boolean {
        val cert=File(application.filesDir,"ci-ca.pem")
        val invite=File(application.filesDir,"ci-invite")
        return application.packageName=="com.petherson.avc.nativepreview" && cert.isFile && invite.isFile
    }
    @androidx.compose.runtime.Composable fun demo(){AutonomousDemo()}
    fun isolated(application:Application)=previewReady(application)
    fun create(application:Application):Sessions {
        val vault=SessionVault(application)
        check(previewReady(application)){"Local preview fixture unavailable"}
        return Sessions(vault,IsolatedApi.factory(File(application.filesDir,"ci-ca.pem").inputStream(),application))
    }
}
