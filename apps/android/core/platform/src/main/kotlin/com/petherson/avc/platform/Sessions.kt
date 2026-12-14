package com.petherson.avc.platform
import com.petherson.avc.contracts.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
class Sessions(private val vault: SessionVault,private val apiFactory:((()->String?)->NativeApi)={NativeApi(it)}) : SessionRepository {
    private val lock = Mutex()
    @Volatile private var token: String? = null
    val api = apiFactory { token }
    private val mutable = MutableStateFlow<SessionState>(SessionState.SignedOut)
    override val state = mutable.asStateFlow()
    /** A retained coroutine for account A must not obtain account B's session. */
    fun scopedApi(accountId:String):NativeApi = apiFactory {
        val captured=token
        val signed=state.value as? SessionState.SignedIn
        captured?.takeIf { signed?.account?.accountId==accountId && token==captured }
    }.bindAccount(accountId)
    override suspend fun login(username:String,password:String,remember:Boolean)=authenticate(remember){api.login(username,password)}
    suspend fun register(email:String,name:String,password:String,invite:String,remember:Boolean)=authenticate(remember){api.register(email,name,password,invite)}
    private suspend fun authenticate(remember:Boolean,credentials:suspend ()->AuthResult)=lock.withLock {
        check(token == null)
        mutable.value = SessionState.Checking
        try {
            withContext(Dispatchers.IO) { vault.clear() }
            token = credentials().token
            val account = api.account()
            if (remember) withContext(Dispatchers.IO) { vault.save(requireNotNull(token)) }
            mutable.value = SessionState.SignedIn(account)
        } catch (e: Exception) {
            token = null
            mutable.value = SessionState.SignedOut
            throw e
        }
    }
    suspend fun acceptGoogle(value:String,remember:Boolean,expectedAccountId:String?=null)=lock.withLock {
        val current=mutable.value as? SessionState.SignedIn
        check(current==null || (expectedAccountId!=null && current.account.accountId==expectedAccountId))
        val keep=remember || (current!=null && withContext(Dispatchers.IO){vault.read()!=null})
        require(value.matches(Regex("[A-Za-z0-9_-]{32,128}")))
        val previousToken=token
        mutable.value=SessionState.Checking
        try {
            // Validate the replacement before touching the existing encrypted session.
            val account=apiFactory { value }.account()
            check(expectedAccountId==null || account.accountId==expectedAccountId)
            withContext(NonCancellable + Dispatchers.IO) {
                if(keep) vault.save(value) else vault.clear()
                token=value
                mutable.value=SessionState.SignedIn(account)
            }
        } catch(e:Exception) {
            token=previousToken
            mutable.value=current ?: SessionState.SignedOut
            throw e
        }
    }
    override suspend fun restore() = lock.withLock {
        if (token != null) return@withLock
        mutable.value = SessionState.Checking
        try {
            token = withContext(Dispatchers.IO) { vault.read() }
            val stored = token
            if (stored == null) mutable.value = SessionState.SignedOut
            else {
                val account = api.account()
                withContext(Dispatchers.IO) { vault.promoteValidated(stored) }
                mutable.value = SessionState.SignedIn(account)
            }
        } catch (e: Exception) {
            token = null
            if (e is ApiFailure && e.status == 401) withContext(Dispatchers.IO) { vault.clear() }
            mutable.value = if (e is ApiFailure && e.status == 401) SessionState.SignedOut else SessionState.Unavailable
            if (e is CancellationException) throw e
        }
    }
    override suspend fun logout() = lock.withLock {
        try { if (token != null) api.logout() }
        finally {
            token = null
            mutable.value = SessionState.SignedOut
            withContext(NonCancellable + Dispatchers.IO) { vault.clear() }
        }
    }
}
