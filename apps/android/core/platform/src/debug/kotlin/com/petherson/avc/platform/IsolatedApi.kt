package com.petherson.avc.platform

import java.io.InputStream
import java.security.KeyStore
import java.security.cert.CertificateFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory

/** Debug/test only. A single ephemeral loopback CA; never trusts all certificates or disables host checks. */
object IsolatedApi {
    fun factory(certificate:InputStream,context:android.content.Context?=null):((()->String?)->NativeApi) {
        val cert=certificate.use{CertificateFactory.getInstance("X.509").generateCertificate(it)}
        val store=KeyStore.getInstance(KeyStore.getDefaultType()).apply{load(null);setCertificateEntry("ci",cert)}
        val trust=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply{init(store)}
        val tls=SSLContext.getInstance("TLS").apply{init(null,trust.trustManagers,null)}.socketFactory
        return {token->NativeApi("https://127.0.0.1:8443",tls,token,context?.let{PendingOperations(it)})}
    }
}
