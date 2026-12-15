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
        return application.packageName in setOf("com.petherson.avc.nativepreview","com.petherson.avc.nativepreview.localowner") && cert.isFile && invite.isFile
    }
    @androidx.compose.runtime.Composable fun demo(){
        val app=androidx.compose.ui.platform.LocalContext.current
        if(app.packageName=="com.petherson.avc.nativepreview.localowner"){
            androidx.compose.foundation.layout.Column {
                androidx.compose.material3.Text("AVC Primeiro Vídeo")
                androidx.compose.material3.Text("Conecte o Android ao computador pelo cabo USB e execute o assistente local. Nenhum acesso à Oracle é habilitado.")
            }
        }else AutonomousDemo()
    }
    fun isolated(application:Application)=previewReady(application)
    fun create(application:Application):Sessions {
        val vault=SessionVault(application)
        check(previewReady(application)){"Local preview fixture unavailable"}
        return Sessions(vault,IsolatedApi.factory(File(application.filesDir,"ci-ca.pem").inputStream(),application))
    }
}
