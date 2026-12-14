package com.petherson.avc.platform

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.provider.Settings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.isActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.URL
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection

data class UpdateSettings(val installedCode: Long, val installedName: String, val channel: String,
    val auto: Boolean, val wifi: Boolean, val history: String, val pendingInstall: Boolean)
data class UpdateOffer(val versionCode: Long, val versionName: String, val sha256: String,
    val size: Long, val changelog: String, val critical: Boolean)
enum class InstallSubmission { PERMISSION_REQUIRED, SUBMITTED }

/** The UI can observe progress, but can never supply an APK URL, certificate or manifest. */
class NativeUpdateClient(context: Context) {
    private val ctx = context.applicationContext
    private val pm = ctx.packageManager
    private val prefs = ctx.getSharedPreferences("avc_updates_v1", Context.MODE_PRIVATE)
    private val lock = Mutex()
    private var candidate: JSONObject? = null
    private val origin = NativeUpdateProtocol.ORIGIN
    private val packageId = NativeUpdateProtocol.PACKAGE
    private val permanent = "4d19237bb263147a7d252cb0d8e64e0c28dd621d1f899e29b2315726901016a2"
    private val directory: File get() = File(ctx.cacheDir,"verified-updates").apply { mkdirs() }
    private fun flags() = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
    private fun info() = pm.getPackageInfo(ctx.packageName, flags())
    private fun version(info: PackageInfo) = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()
    @Suppress("DEPRECATION")
    private fun cert(info: PackageInfo): ByteArray {
        val signs = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else info.signatures
        require(signs != null && signs.size == 1) { "Certificado único obrigatório" }
        return signs[0].toByteArray()
    }
    private fun productionCertificate(): ByteArray {
        check(ctx.packageName == packageId) { "Atualização de produção indisponível no preview" }
        return cert(info()).also { check(NativeUpdateProtocol.digest(it) == permanent) { "Assinatura instalada incompatível" } }
    }
    private fun channel() = prefs.getString("channel","experimental")?.also {
        require(it == "experimental" || it == "stable") { "Canal inválido" }
    } ?: "experimental"
    private fun pending(): Boolean {
        val id = prefs.getInt("pendingSession",-1)
        return id >= 0 && pm.packageInstaller.getSessionInfo(id) != null
    }
    private fun reconcile() {
        val installed = info()
        val code = prefs.getLong("pendingCode",0)
        if (code > 0 && version(installed) >= code) {
            val history = (installed.versionName + " · " + java.util.Date() + "\n" + prefs.getString("history","").orEmpty()).take(4000)
            check(prefs.edit().putString("history",history).remove("pendingCode").remove("pendingVersion").remove("pendingSession").commit())
        }
    }
    suspend fun settings(): UpdateSettings = lock.withLock {
        withContext(Dispatchers.IO) {
            reconcile()
            val installed = info()
            UpdateSettings(version(installed),installed.versionName.orEmpty(),channel(),prefs.getBoolean("auto",false),
                prefs.getBoolean("wifi",true),prefs.getString("history","").orEmpty(),pending())
        }
    }
    suspend fun configure(channel: String, auto: Boolean, wifi: Boolean) = lock.withLock {
        require(channel in setOf("experimental","stable"))
        withContext(Dispatchers.IO) {
            check(!pending()) { "Há uma instalação pendente" }
            candidate = null
            check(prefs.edit().putString("channel",channel).putBoolean("auto",auto).putBoolean("wifi",wifi).commit())
        }
    }
    private fun connect(url: String): HttpsURLConnection {
        require(url.startsWith(origin + "/"))
        return (URL(url).openConnection() as HttpsURLConnection).apply {
            instanceFollowRedirects = false
            connectTimeout = 12_000
            readTimeout = 15_000
            setRequestProperty("Accept-Encoding","identity")
            setRequestProperty("Cache-Control","no-cache")
        }
    }
    private fun text(url: String, limit: Int): String {
        val c = connect(url)
        try {
            check(c.responseCode == 200) { "HTTP " + c.responseCode }
            return c.inputStream.use { input ->
                val out = ByteArrayOutputStream()
                val buf = ByteArray(4096)
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    check(out.size() + n <= limit) { "Resposta excessiva" }
                    out.write(buf,0,n)
                }
                out.toString("UTF-8")
            }
        } finally { c.disconnect() }
    }
    suspend fun check(): UpdateOffer? = lock.withLock {
        withContext(Dispatchers.IO) {
            candidate = null
            val certificate = productionCertificate()
            reconcile()
            val installed = version(info())
            val ch = channel()
            val m = NativeUpdateProtocol.validateEnvelope(text(origin+"/android-updates/"+ch+"/manifest.json",50000),
                certificate,installed,Build.VERSION.SDK_INT,ch)
            val code = m.getLong("versionCode")
            check(code >= prefs.getLong("highest_"+ch,0)) { "Manifesto antigo rejeitado" }
            check(prefs.edit().putLong("highest_"+ch,code).commit())
            if (code == installed) return@withContext null
            candidate = m
            UpdateOffer(code,m.getString("versionName"),m.getString("sha256"),m.getLong("size"),
                m.getString("changelog"),m.getBoolean("critical"))
        }
    }
    private fun selected(): JSONObject {
        productionCertificate()
        val m = requireNotNull(candidate) { "Verifique a atualização antes de continuar" }
        check(m.getString("channel") == channel() && m.getLong("versionCode") > version(info()))
        return m
    }
    private fun part(m: JSONObject) = File(directory,m.getString("sha256")+".part.apk")
    private fun networkAllowed(): Boolean {
        if (!prefs.getBoolean("wifi",true)) return true
        val cm = ctx.getSystemService(ConnectivityManager::class.java) ?: return false
        return cm.getNetworkCapabilities(cm.activeNetwork)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
    }
    private fun verifyApk(file: File,m: JSONObject) {
        if (file.length() != m.getLong("size") || NativeUpdateProtocol.fileDigest(file) != m.getString("sha256")) {
            file.delete()
            error("Integridade do APK inválida")
        }
        val archive = pm.getPackageArchiveInfo(file.absolutePath,flags())
        if (archive == null || archive.packageName != packageId || version(archive) != m.getLong("versionCode") ||
            archive.versionName != m.getString("versionName") || !MessageDigest.isEqual(productionCertificate(),cert(archive))) {
            file.delete()
            error("Pacote ou certificado incompatível")
        }
    }
    // Progress callback is invoked on IO; use StateFlow or switch to main in the ViewModel.
    suspend fun download(progress: (Long,Long) -> Unit) = lock.withLock {
        withContext(Dispatchers.IO) {
            val scope = currentCoroutineContext()
            val m = selected()
            check(networkAllowed()) { "Wi-Fi necessário" }
            val f = part(m)
            val total = m.getLong("size")
            if (f.length() > total) check(f.delete())
            val offset = f.length()
            if (offset < total) {
                check(directory.usableSpace >= total-offset+8*1024*1024) { "Espaço insuficiente" }
                val c = connect(m.getString("url"))
                try {
                    NativeUpdateProtocol.transfer(c,f,offset,total,{scope.isActive && networkAllowed()},
                        {received,size -> progress(received,size)})
                } finally { c.disconnect() }
            }
            verifyApk(f,m)
            progress(total,total)
        }
    }
    fun installPermissionIntent(): Intent {
        productionCertificate()
        return Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+packageId))
    }
    suspend fun install(idle: Boolean): InstallSubmission = lock.withLock {
        withContext(Dispatchers.IO) {
            check(idle && !pending()) { "Finalize a operação atual antes de instalar" }
            val m = selected()
            if (!pm.canRequestPackageInstalls()) return@withContext InstallSubmission.PERMISSION_REQUIRED
            val f = part(m)
            verifyApk(f,m)
            val ready = JSONObject(text(origin+"/ready",8192))
            check(ready.optString("status") == "ready" && ready.optString("release") == m.getString("minBackend")) { "Backend incompatível" }
            val installer = pm.packageInstaller
            val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                setAppPackageName(packageId)
                setSize(f.length())
                if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED)
            }
            val id = installer.createSession(params)
            try {
                installer.openSession(id).use { session ->
                    f.inputStream().use { input -> session.openWrite("base.apk",0,f.length()).use { output ->
                        input.copyTo(output,65536)
                        session.fsync(output)
                    } }
                    val callback = Intent(ctx,NativeUpdateStatusActivity::class.java)
                        .setAction("com.petherson.avc.UPDATE_STATUS").putExtra("sessionId",id)
                    val pending = PendingIntent.getActivity(ctx,id,callback,PendingIntent.FLAG_UPDATE_CURRENT or
                        (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0))
                    check(prefs.edit().putInt("pendingSession",id).putString("pendingVersion",m.getString("versionName"))
                        .putLong("pendingCode",m.getLong("versionCode")).commit())
                    session.commit(pending.intentSender)
                }
            } catch (e: Exception) {
                runCatching { installer.abandonSession(id) }
                prefs.edit().remove("pendingSession").remove("pendingCode").remove("pendingVersion").commit()
                throw e
            }
            // Keep the verified cache for retry if installation is declined.
            InstallSubmission.SUBMITTED
        }
    }
    suspend fun cancelInstallation() = lock.withLock {
        withContext(Dispatchers.IO) {
            val id = prefs.getInt("pendingSession",-1)
            if (id >= 0 && pending()) pm.packageInstaller.abandonSession(id)
            check(prefs.edit().remove("pendingSession").remove("pendingCode").remove("pendingVersion").commit())
        }
    }
}
