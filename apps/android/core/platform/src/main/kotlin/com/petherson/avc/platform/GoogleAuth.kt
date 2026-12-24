package com.petherson.avc.platform

import android.content.Context
import android.content.Intent
import android.content.pm.verify.domain.DomainVerificationManager
import android.content.pm.verify.domain.DomainVerificationUserState
import android.net.Uri
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonPrimitive
import org.json.JSONObject
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Strict HTTPS App Link protocol, independent of the UI and any WebView. */
object GoogleReturn {
    const val HOST="foreword.vercel.app"
    const val LEGACY_HOST="ai-video-creator-pearl.vercel.app"
    const val PATH="/android-oauth-return.html"
    const val FALLBACK_SCHEME="avc-google"
    const val FALLBACK_HOST="oauth"
    const val REDIRECT="https://foreword.vercel.app/oauth-google.html"
    data class Result(val state:String,val code:String) {
        override fun toString()="GoogleReturn.Result(redacted)"
    }
    fun parse(uri:Uri):Result? {
        val https=uri.scheme=="https"&&(uri.host==HOST||uri.host==LEGACY_HOST)&&uri.encodedPath==PATH
        val fallback=uri.scheme==FALLBACK_SCHEME&&uri.host==FALLBACK_HOST&&uri.encodedPath=="/return"
        if((!https&&!fallback)||uri.port!=-1||uri.userInfo!=null||
            uri.fragment!=null||uri.queryParameterNames!=setOf("state","code"))return null
        val state=uri.getQueryParameters("state").singleOrNull()?:return null
        val code=uri.getQueryParameters("code").singleOrNull()?:return null
        if(!state.matches(Regex("[A-Za-z0-9_-]{43,128}"))||code.isBlank()||code.length>4096||code.any{it.isISOControl()})return null
        return Result(state,code)
    }
    fun authorization(uri:Uri,state:String):Boolean =
        uri.scheme=="https"&&uri.host=="accounts.google.com"&&uri.port==-1&&uri.userInfo==null&&
        uri.encodedPath=="/o/oauth2/v2/auth"&&uri.fragment==null&&
        uri.getQueryParameters("state").singleOrNull()==state&&
        uri.getQueryParameters("redirect_uri").singleOrNull()==REDIRECT&&
        uri.getQueryParameters("code_challenge_method").singleOrNull()=="S256"&&
        uri.getQueryParameters("response_type").singleOrNull()=="code"&&
        uri.getQueryParameters("code_challenge").singleOrNull()?.matches(Regex("[A-Za-z0-9_-]{43,128}"))==true
}

/** Temporary encrypted browser proof; consumed once before exchanging the OAuth code. */
class GoogleProofStore(context:Context) {
    private val prefs=context.getSharedPreferences("avc_native_google_proof_v1",Context.MODE_PRIVATE)
    private val alias="avc.native.google.proof.v1"
    private val aad="avc-native-google-proof-v1".toByteArray(Charsets.UTF_8)
    data class Proof(val state:String,val browser:String,val remember:Boolean,val expires:Long,val accountId:String?=null) {
        override fun toString()="GoogleProofStore.Proof(redacted)"
    }
    private fun key(create:Boolean):SecretKey {
        val ks=KeyStore.getInstance("AndroidKeyStore").apply{load(null)}
        (ks.getKey(alias,null) as? SecretKey)?.let{return it}
        check(create){"OAuth indisponível"}
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore").apply{
            init(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build())
        }.generateKey()
    }
    @Synchronized fun save(p:Proof) {
        require(p.state.matches(Regex("[A-Za-z0-9_-]{43,128}"))&&p.browser.matches(Regex("[a-f0-9]{64}")))
        val plain=JSONObject().put("state",p.state).put("browser",p.browser).put("remember",p.remember).put("expires",p.expires).put("accountId",p.accountId)
            .toString().toByteArray(Charsets.UTF_8)
        val c=Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE,key(true));c.updateAAD(aad)
        val value=Base64.encodeToString(c.iv+c.doFinal(plain),Base64.NO_WRAP)
        check(prefs.edit().putString("sealed",value).commit())
    }
    @Synchronized fun take(state:String,now:Long=System.currentTimeMillis()):Proof? {
        val encoded=prefs.getString("sealed",null)?:return null
        val bytes=Base64.decode(encoded,Base64.NO_WRAP)
        require(bytes.size in 29..4096)
        val c=Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE,key(false),GCMParameterSpec(128,bytes.copyOfRange(0,12)));c.updateAAD(aad)
        val data=JSONObject(String(c.doFinal(bytes.copyOfRange(12,bytes.size)),Charsets.UTF_8))
        val p=Proof(data.getString("state"),data.getString("browser"),data.getBoolean("remember"),data.getLong("expires"),data.optString("accountId").takeIf { it.isNotBlank()&&it!="null" })
        if(now>p.expires){clear();return null}
        if(p.state!=state)return null
        clear()
        return p
    }
    @Synchronized fun clear(){check(prefs.edit().remove("sealed").commit())}
}
class GoogleAuth(context:Context,private val api:NativeApi) {
    private val ctx=context.applicationContext
    private val store=GoogleProofStore(ctx)
    fun linksVerified():Boolean {
        if(ctx.packageName!="com.petherson.avc")return false
        return runCatching{
            if(Build.VERSION.SDK_INT>=31){
                val manager=ctx.getSystemService(DomainVerificationManager::class.java)
                val state=manager?.getDomainVerificationUserState(ctx.packageName)
                state?.isLinkHandlingAllowed==true&&state.hostToStateMap[GoogleReturn.HOST]==DomainVerificationUserState.DOMAIN_STATE_VERIFIED
            }else{
                val intent=Intent(Intent.ACTION_VIEW,Uri.parse("https://"+GoogleReturn.HOST+GoogleReturn.PATH))
                    .addCategory(Intent.CATEGORY_BROWSABLE)
                ctx.packageManager.resolveActivity(intent,0)?.activityInfo?.packageName==ctx.packageName
            }
        }.getOrDefault(false)
    }
    suspend fun start(remember:Boolean,password:String?=null,accountId:String?=null):Intent {
        require((password==null)==(accountId==null))
        check(ctx.packageName=="com.petherson.avc"){ "Use a versão instalada do Foreword" }
        check(api.googleEnabled()){ "Google indisponível" }
        val browser=ByteArray(32).also{SecureRandom().nextBytes(it)}.joinToString(""){ "%02x".format(it.toInt() and 255) }
        val result=if(password==null)api.googleStart(browser) else api.googleLink(browser,password)
        val state=(result["state"] as? JsonPrimitive)?.content?:error("Estado inválido")
        val uri=Uri.parse((result["url"] as? JsonPrimitive)?.content?:error("URL inválida"))
        require(state.matches(Regex("[A-Za-z0-9_-]{43,128}"))&&GoogleReturn.authorization(uri,state))
        withContext(Dispatchers.IO){store.save(GoogleProofStore.Proof(state,browser,remember,System.currentTimeMillis()+300000,accountId))}
        return Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE)
    }
    sealed interface Outcome {
        data class Authenticated(val token:String,val remember:Boolean,val accountId:String?=null):Outcome {
            override fun toString()="GoogleAuth.Authenticated(redacted)"
        }
        data object InviteRequired:Outcome
        data object Ignored:Outcome
    }
    suspend fun finish(uri:Uri):Outcome {
        val result=GoogleReturn.parse(uri)?:return Outcome.Ignored
        val proof=withContext(Dispatchers.IO){store.take(result.state)}?:return Outcome.Ignored
        val response=api.googleFinish(proof.browser,result.state,result.code)
        return when((response["status"] as? JsonPrimitive)?.content) {
            "authenticated"->Outcome.Authenticated((response["token"] as? JsonPrimitive)?.content?:error("Sessão inválida"),proof.remember,proof.accountId)
            "invite_required"->Outcome.InviteRequired
            else->error("Resposta OAuth inválida")
        }
    }
    suspend fun cancel(){withContext(Dispatchers.IO){store.clear()}}
}
