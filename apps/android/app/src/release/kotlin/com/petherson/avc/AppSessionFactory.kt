package com.petherson.avc
import android.app.Application
import com.petherson.avc.platform.NativeApi
import com.petherson.avc.platform.SessionVault
import com.petherson.avc.platform.Sessions

internal object AppSessionFactory {
    @androidx.compose.runtime.Composable fun demo(){error("Demo is debug-only")}
    fun previewReady(application:Application)=true
    fun isolated(application:Application)=false
    fun create(application:Application)=Sessions(SessionVault(application)){token->NativeApi(token,application)}
}
