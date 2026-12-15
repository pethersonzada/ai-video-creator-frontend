package com.petherson.avc

import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.compose.ui.platform.LocalContext
import com.petherson.avc.platform.GoogleAuth
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.petherson.avc.contracts.SessionState
import com.petherson.avc.platform.ApiFailure
import com.petherson.avc.platform.SessionVault
import com.petherson.avc.platform.Sessions
import com.petherson.avc.platform.NativeApi
import com.petherson.avc.platform.JobNotifications
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

internal class SessionViewModel(application: Application) : AndroidViewModel(application) {
    val isolatedFixture=AppSessionFactory.isolated(application)
    private val sessions = AppSessionFactory.create(application)
    val state = sessions.state
    val api = sessions.api
    fun productionApi(accountId:String)=sessions.scopedApi(accountId)
    private val google=GoogleAuth(application,api)
    private val googleBusy=MutableStateFlow(false)
    val googleWorking=googleBusy.asStateFlow()
    private val message = MutableStateFlow<String?>(null)
    val error = message.asStateFlow()

    init { restore() }

    fun restore() = viewModelScope.launch { sessions.restore() }

    fun login(username: String, password: String, remember: Boolean) {
        if (state.value != SessionState.SignedOut) return
        viewModelScope.launch {
            message.value = null
            try {
                sessions.login(username.trim(), password, remember)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                message.value = when ((e as? ApiFailure)?.status) {
                    401, 403 -> "Confira seu usuário e senha."
                    429 -> "Muitas tentativas. Aguarde antes de tentar novamente."
                    else -> "Não foi possível entrar. Confira sua conexão e tente novamente."
                }
            }
        }
    }

    fun register(email:String,name:String,password:String,invite:String,remember:Boolean) {
        if(state.value!=SessionState.SignedOut)return
        viewModelScope.launch {
            message.value=null
            try{sessions.register(email.trim(),name.trim(),password,invite.trim(),remember)}
            catch(e:CancellationException){throw e}
            catch(e:Exception){message.value=when((e as? ApiFailure)?.status){
                403->"Convite inválido ou expirado.";409->"E-mail já cadastrado.";422->"Confira nome, e-mail e senha.";429->"Muitas tentativas. Tente mais tarde.";else->"Não foi possível confirmar o cadastro. Confira a conexão e tente entrar antes de repetir."
            }}
        }
    }
    fun googleStart(remember:Boolean,open:(Intent)->Unit) {
        if(state.value!=SessionState.SignedOut||!googleBusy.compareAndSet(false,true))return
        viewModelScope.launch {
            message.value=null
            try { open(google.start(remember)) }
            catch(e:CancellationException){throw e}
            catch(e:Exception){google.cancel();message.value=when((e as? ApiFailure)?.status){429->"Muitas tentativas. Tente novamente mais tarde.";503->"Google não configurado no servidor.";else->"Não foi possível abrir o Google. Confira a conexão ou entre com senha."}}
            finally{googleBusy.value=false}
        }
    }
    fun googleLink(password:String,open:(Intent)->Unit) {
        val account=(state.value as? SessionState.SignedIn)?.account ?: return
        if(!googleBusy.compareAndSet(false,true))return
        viewModelScope.launch {
            message.value=null
            try { open(google.start(false,password,account.accountId)) }
            catch(e:CancellationException){throw e}
            catch(e:Exception){google.cancel();message.value=if((e as? ApiFailure)?.status==401)"Senha incorreta." else "Não foi possível vincular o Google."}
            finally{googleBusy.value=false}
        }
    }
    fun googleReturn(uri:Uri) {
        viewModelScope.launch {
            // Restore the vault first after a cold-start callback. Never replace an active account.
            sessions.restore()
            if(state.value !is SessionState.SignedIn && state.value!=SessionState.SignedOut)return@launch
            if(!googleBusy.compareAndSet(false,true))return@launch
            try {
                when(val outcome=google.finish(uri)){
                    is GoogleAuth.Outcome.Authenticated->sessions.acceptGoogle(outcome.token,outcome.remember,outcome.accountId)
                    GoogleAuth.Outcome.InviteRequired->message.value="Este Google ainda não está vinculado. Entre com sua senha e vincule em Conta > Segurança."
                    GoogleAuth.Outcome.Ignored->message.value="Retorno Google expirado ou inválido. Inicie novamente."
                }
            }catch(e:CancellationException){throw e}
            catch(_:Exception){message.value="Não foi possível concluir a autenticação Google. Inicie novamente."}
            finally{googleBusy.value=false}
        }
    }
    fun logout() {
        viewModelScope.launch {
            try {
                val account = (state.value as? SessionState.SignedIn)?.account
                if (account != null && !isolatedFixture) withContext(Dispatchers.IO) {
                    runCatching { JobNotifications.deactivate(getApplication<Application>(), account.accountId) }
                }
                google.cancel()
                sessions.logout()
            }
            catch (e: CancellationException) { throw e }
            catch (_: Exception) { message.value = "A conexão falhou ao encerrar a sessão remota." }
        }
    }
}

@Composable
internal fun SessionGate(session: SessionViewModel = viewModel()) {
    val state by session.state.collectAsStateWithLifecycle()
    val error by session.error.collectAsStateWithLifecycle()
    val googleBusy by session.googleWorking.collectAsStateWithLifecycle()
    val context=LocalContext.current
    val remoteOwner=context.packageName=="com.petherson.avc.nativepreview.remoteowner"
    when (val current = state) {
        is SessionState.SignedIn -> key(current.account.accountId) {
            LaunchedEffect(current.account.accountId) {
                withContext(Dispatchers.IO) {
                    if(!session.isolatedFixture)runCatching { JobNotifications.activate(context.applicationContext, current.account.accountId) }
                }
            }
            val draft: DraftViewModel = viewModel(key = "draft:${current.account.accountId}")
            val productionApi=remember(session,current.account.accountId){session.productionApi(current.account.accountId)}
            NativeUi(draft = draft, api = productionApi, account = current.account, onLogout = { draft.stopSubmission(); session.logout() }, googleAccount = if(remoteOwner)null else { { GoogleAccountPanel(session, error, googleBusy) } })
        }
        else -> Surface(modifier = Modifier.fillMaxSize()) {
            Box(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
                when (current) {
                    SessionState.Checking -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Column(horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(12.dp)){
                            CircularProgressIndicator();Text("Verificando sessão…")
                        }
                    }
                    SessionState.Unavailable -> Page("Reconectar") {
                        Text("A sessão salva não pôde ser verificada.")
                        PrimaryButton(onClick = { session.restore() }) { Text("Tentar novamente") }
                    }
                    else -> LoginScreen(error, googleBusy=googleBusy, onGoogle=if(remoteOwner)null else { remember -> session.googleStart(remember){intent->context.startActivity(intent)} }, onLogin=session::login,onRegister=if(remoteOwner)null else session::register, onReturn=if(remoteOwner)null else { value:String -> session.googleReturn(Uri.parse(value)) })
                }
            }
        }
    }
}

@Composable
internal fun LoginScreen(error: String?, googleBusy:Boolean=false, onGoogle:((Boolean)->Unit)?=null, onReturn: ((String)->Unit)?=null,onRegister:((String,String,String,String,Boolean)->Unit)?=null, onLogin: (String, String, Boolean) -> Unit) {
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var rememberSession by remember { mutableStateOf(false) }
    var registering by androidx.compose.runtime.saveable.rememberSaveable{mutableStateOf(false)}
    if(registering&&onRegister!=null){RegistrationScreen(error,onBack={registering=false},onRegister=onRegister);return}
    Surface(Modifier.fillMaxSize(),color=MaterialTheme.colorScheme.background) {
    Box(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
    Page("Entrar") {
        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){FilmMark();Text("AI Video Creator",style=MaterialTheme.typography.titleLarge)}
        Text("Seu estúdio. Suas histórias.",style=MaterialTheme.typography.displaySmall)
        Text("Acesse seu estúdio e continue de onde parou.",style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
        onGoogle?.let { action ->
            GoogleSignInButton(onClick={password="";action(rememberSession)},busy=googleBusy)
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){HorizontalDivider(Modifier.weight(1f));Text("ou use sua conta",style=MaterialTheme.typography.bodySmall);HorizontalDivider(Modifier.weight(1f))}
        }
        OutlinedTextField(username, { username = it }, Modifier.fillMaxWidth(),
            label = { Text("Usuário") }, singleLine = true)
        OutlinedTextField(password, { password = it }, Modifier.fillMaxWidth(),
            label = { Text("Senha") }, singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            visualTransformation = PasswordVisualTransformation())
        Row(
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(
                value = rememberSession, role = Role.Checkbox, onValueChange = { rememberSession = it }
            ),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Checkbox(rememberSession, onCheckedChange = null)
            Spacer(Modifier.width(LayoutTokens.gap))
            Text("Manter sessão conectada")
        }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        SecondaryButton(
            onClick = { onLogin(username, password, rememberSession); password = "" },
            enabled = !googleBusy && username.isNotBlank() && password.isNotEmpty(),
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
        ) { Text("Entrar") }
        if(onRegister!=null)TertiaryButton(onClick={password="";registering=true},enabled=!googleBusy,modifier=Modifier.fillMaxWidth()){Text("Criar conta com convite")}
        HorizontalDivider()
        onReturn?.let { action ->
            GoogleReturnRecovery(action)
        }
        var showUpdates by remember { mutableStateOf(false) }
        TertiaryButton(onClick={showUpdates=!showUpdates}) {
            Text(if(showUpdates) "Fechar atualizações" else "Verificar atualização do aplicativo")
        }
        if(showUpdates)UpdateSettingsScreen()
    }
    }
    }
}
