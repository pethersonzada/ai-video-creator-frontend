package com.petherson.avc

import android.app.Application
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
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

internal class SessionViewModel(application: Application) : AndroidViewModel(application) {
    private val sessions = Sessions(SessionVault(application))
    val state = sessions.state
    val api = sessions.api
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

    fun logout() {
        viewModelScope.launch {
            try { sessions.logout() }
            catch (e: CancellationException) { throw e }
            catch (_: Exception) { message.value = "A conexão falhou ao encerrar a sessão remota." }
        }
    }
}

@Composable
internal fun SessionGate(session: SessionViewModel = viewModel()) {
    val state by session.state.collectAsStateWithLifecycle()
    val error by session.error.collectAsStateWithLifecycle()
    when (val current = state) {
        is SessionState.SignedIn -> key(current.account.accountId) {
            val draft: DraftViewModel = viewModel(key = "draft:${current.account.accountId}")
            NativeUi(draft = draft, api = session.api, onLogout = { draft.stopSubmission(); session.logout() })
        }
        else -> Surface(modifier = Modifier.fillMaxSize()) {
            Box(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
                when (current) {
                    SessionState.Checking -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                    SessionState.Unavailable -> Page("Reconectar") {
                        Text("A sessão salva não pôde ser verificada.")
                        Button(onClick = { session.restore() }) { Text("Tentar novamente") }
                    }
                    else -> LoginScreen(error, session::login)
                }
            }
        }
    }
}

@Composable
internal fun LoginScreen(error: String?, onLogin: (String, String, Boolean) -> Unit) {
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var rememberSession by remember { mutableStateOf(false) }
    Page("Entrar") {
        Text("AI Video Creator", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.primary)
        Text("Seu estúdio audiovisual. Entre para recuperar seus projetos e integrações.", style = MaterialTheme.typography.bodyMedium)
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
        Button(
            onClick = { onLogin(username, password, rememberSession); password = "" },
            enabled = username.isNotBlank() && password.isNotEmpty(),
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
        ) { Text("Entrar") }
        HorizontalDivider()
        PrivacySettings()
        var showUpdates by remember { mutableStateOf(false) }
        OutlinedButton(onClick={showUpdates=!showUpdates},modifier=Modifier.fillMaxWidth()) {
            Text(if(showUpdates) "Fechar atualizações" else "Verificar atualização do aplicativo")
        }
        if(showUpdates)UpdateSettingsScreen()
    }
}
