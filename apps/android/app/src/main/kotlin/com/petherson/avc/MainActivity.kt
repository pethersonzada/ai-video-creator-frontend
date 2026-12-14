package com.petherson.avc

import android.os.Bundle
import android.content.Intent
import androidx.activity.viewModels
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.activity.compose.LocalActivity
import androidx.navigation.NavController
import com.petherson.avc.platform.CaptureWindow
import com.petherson.avc.platform.LocalPreferences
import com.petherson.avc.platform.JobNotifications
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.*
import androidx.navigation.NavGraph.Companion.findStartDestination
import com.petherson.avc.contracts.Account
import com.petherson.avc.contracts.ProductionRepository

class MainActivity : ComponentActivity() {
    internal lateinit var capture: CaptureWindow
    internal var notificationTarget by mutableStateOf<JobNotifications.Target?>(null)
        private set
    internal fun consumeNotificationTarget() { notificationTarget = null }
    private val session:SessionViewModel by viewModels()
    override fun onNewIntent(intent:Intent){super.onNewIntent(intent);handleReturn(intent)}
    private fun handleReturn(intent:Intent?){
        if (intent?.action == JobNotifications.ACTION_OPEN_JOB) {
            notificationTarget = JobNotifications.target(intent)
            intent.removeExtra("account")
            intent.removeExtra("job")
            intent.data = null
            intent.action = Intent.ACTION_MAIN
            return
        }
        if(intent?.action==Intent.ACTION_VIEW){
            val uri=intent.data
            intent.data=null // do not retain the authorization code in the activity Intent
            if(uri!=null)session.googleReturn(uri)
        }
    }
    override fun onResume() { super.onResume(); capture.setForeground(true) }
    override fun onPause() { capture.setForeground(false); super.onPause() }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        capture = CaptureWindow(window)
        enableEdgeToEdge()
        setContent { AtelierTheme {
            val preferences = remember { LocalPreferences(applicationContext) }
            val allowed by preferences.allowCapture.collectAsStateWithLifecycle(initialValue = false)
            SideEffect { capture.setPreference(allowed) }
            SessionGate(session)
        } }
        handleReturn(intent)
    }
}

private enum class Tab(val route: String, val label: String, val icon: ImageVector) {
    Create("create", "Criar", Icons.Default.Add),
    Studio("studio", "Estúdio", Icons.Default.PlayArrow),
    Projects("projects", "Projetos", Icons.Default.List),
    Account("account", "Conta", Icons.Default.Person)
}

private val sections = listOf(
    "Perfil", "Segurança", "Provedores de IA", "Consumo",
    "Notificações", "Preferências", "Atualizações", "Sobre o aplicativo"
)

@Composable
internal fun NativeUi(draft: DraftViewModel = viewModel(), api: ProductionRepository? = null, onLogout: (() -> Unit)? = null, account: Account? = null) {
    val sending by draft.busy.collectAsStateWithLifecycle()
    val nav = rememberNavController()
    val activity = LocalActivity.current as? MainActivity
    var requestedJob by rememberSaveable(account?.accountId) { mutableStateOf<String?>(null) }
    fun openJob(id: String) {
        requestedJob = id
        nav.navigate(Tab.Studio.route) {
            popUpTo(nav.graph.findStartDestination().id)
            launchSingleTop = true
        }
    }
    val submittedJob by draft.newJob.collectAsStateWithLifecycle()
    LaunchedEffect(submittedJob) {
        submittedJob?.let { openJob(it); draft.consumeJob() }
    }
    val notificationTarget = activity?.notificationTarget
    LaunchedEffect(notificationTarget, account?.accountId) {
        if (notificationTarget != null) {
            if (notificationTarget.accountId == account?.accountId) openJob(notificationTarget.jobId)
            activity?.consumeNotificationTarget()
        }
    }
    DisposableEffect(nav, activity) {
        val listener = NavController.OnDestinationChangedListener { _, destination, _ ->
            // Only non-credential destinations permit the owner's explicit opt-in.
            activity?.capture?.setSensitive(destination.route !in setOf("create", "studio", "projects", "account/5", "account/6"))
        }
        nav.addOnDestinationChangedListener(listener)
        onDispose { activity?.capture?.setSensitive(true); nav.removeOnDestinationChangedListener(listener) }
    }
    val route = nav.currentBackStackEntryAsState().value?.destination?.route
    val selected = Tab.entries.firstOrNull { it.route == route } ?: Tab.Account
    Scaffold(
        contentWindowInsets = WindowInsets.safeDrawing,
        bottomBar = {
            NavigationBar(
                windowInsets = WindowInsets.safeDrawing.only(
                    WindowInsetsSides.Bottom + WindowInsetsSides.Horizontal
                )
            ) {
                Tab.entries.forEach { tab ->
                    NavigationBarItem(
                        selected = selected == tab,
                        onClick = {
                            nav.navigate(tab.route) {
                                popUpTo(nav.graph.findStartDestination().id)
                                launchSingleTop = true
                            }
                        },
                        icon = { Icon(tab.icon, contentDescription = null) },
                        label = { Text(tab.label) }
                    )
                }
            }
        }
    ) { padding ->
        NavHost(
            navController = nav,
            startDestination = Tab.Create.route,
            modifier = Modifier.padding(padding).consumeWindowInsets(padding),
            enterTransition = { fadeIn(tween(LayoutTokens.routeTransitionMillis)) },
            exitTransition = { fadeOut(tween(LayoutTokens.routeTransitionMillis)) }
        ) {
            composable(Tab.Create.route) { CreateScreen(draft, api) }
            composable(Tab.Studio.route) {
                Page("Estúdio") {
                    if (api == null) Text("Abra um projeto existente para revisar cenas e produções.")
                    else JobList(api, requestedJob) { requestedJob = null }
                    HorizontalDivider()
                    LocalVideoPanel()
                }
            }
            composable(Tab.Projects.route) {
                Page("Projetos") { if (api == null) Text("Nenhum projeto carregado.") else ProjectList(api) }
            }
            composable(Tab.Account.route) {
                Page("Minha conta") {
                    Text("Gerencie sua sessão, integrações e privacidade.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    onLogout?.let { action -> OutlinedButton(onClick = { activity?.capture?.setSensitive(true); action() }, modifier = Modifier.fillMaxWidth()) { Text("Sair") } }
                    sections.forEachIndexed { index, title ->
                        OutlinedCard(onClick = { activity?.capture?.setSensitive(true); nav.navigate("account/$index") }, modifier = Modifier.fillMaxWidth()) {
                            ListItem(headlineContent = { Text(title) }, trailingContent = { Text("›", style = MaterialTheme.typography.titleLarge) })
                        }
                    }
                }
            }
            sections.forEachIndexed { index, title ->
                composable("account/$index") {
                    Page(title) {
                        TextButton(onClick = { nav.popBackStack() }) { Text("Voltar para Minha conta") }
                        when {
                            index == 0 && account != null -> {
                                ListItem(headlineContent = { Text(account.displayName ?: account.username) },
                                    supportingContent = { Text(account.username) })
                                account.email?.let { email ->
                                    ListItem(headlineContent = { Text("E-mail") }, supportingContent = { Text(email) })
                                }
                            }
                            index == 2 && api != null -> ProviderList(api)
                            index == 5 -> PrivacySettings()
                            index == 4 && account != null -> NotificationSettings(account.accountId, ::openJob)
                            index == 6 -> UpdateSettingsScreen(canInstall = !sending)
                            index == 7 -> Text("AI Video Creator · Android nativo")
                            else -> Text("Ainda não integrado nesta versão de desenvolvimento.")
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun Page(title: String, content: @Composable ColumnScope.() -> Unit) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = LayoutTokens.maxWidth).fillMaxSize()) {
            Surface(color = MaterialTheme.colorScheme.surface, modifier = Modifier.fillMaxWidth()) {
                Text(title, Modifier.padding(horizontal = LayoutTokens.section, vertical = 16.dp).semantics { heading() },
                    style = MaterialTheme.typography.headlineLarge)
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(LayoutTokens.section),
                verticalArrangement = Arrangement.spacedBy(LayoutTokens.gap), content = content)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CreateScreen(draft: DraftViewModel, api: ProductionRepository?) {
    val prompt by draft.prompt.collectAsStateWithLifecycle()
    val duration by draft.duration.collectAsStateWithLifecycle()
    val parts by draft.parts.collectAsStateWithLifecycle()
    val style by draft.style.collectAsStateWithLifecycle()
    val target by draft.target.collectAsStateWithLifecycle()
    var targets by remember(api) { mutableStateOf<List<String>>(listOf("auto")) }
    LaunchedEffect(api) {
        if (api != null) {
            try {
                val caps = api.capabilities()
                targets = if (caps.budgetUsd == 0) caps.targets.filter { it in setOf("auto","groq","openrouter","cerebras") }
                    else emptyList()
            } catch (e: kotlinx.coroutines.CancellationException) { throw e }
            catch (_: Exception) { targets = listOf("auto") }
        }
    }
    Page("Criar vídeo") {
        OutlinedTextField(
            value = prompt,
            onValueChange = draft::changePrompt,
            modifier = Modifier.fillMaxWidth(),
            label = { Text("Ideia do vídeo") },
            supportingText = { Text("${prompt.length}/90") },
            minLines = 3
        )
        Surface(
            shape = MaterialTheme.shapes.medium,
            color = MaterialTheme.colorScheme.surfaceContainer,
            tonalElevation = LayoutTokens.panelElevation
        ) {
            Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Duração", Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(30, 60, 90).forEach { option ->
                        FilterChip(
                            selected = duration == option,
                            onClick = { draft.changeDuration(option) },
                            label = { Text("$option segundos") },
                            modifier = Modifier.heightIn(min = 48.dp)
                        )
                    }
                }
                Text("Partes", Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TextButton(onClick = { draft.changeParts(parts - 1) }, enabled = parts > 1) { Text("Reduzir") }
                    Text(parts.toString())
                    TextButton(onClick = { draft.changeParts(parts + 1) }, enabled = parts < 8) { Text("Aumentar") }
                }
                Text("Estilo", Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("Documentário", "Suspense", "Aventura").forEach { option ->
                        FilterChip(
                            selected = style == option,
                            onClick = { draft.changeStyle(option) },
                            label = { Text(option) },
                            modifier = Modifier.heightIn(min = 48.dp)
                        )
                    }
                }
            }
        }
        if (api != null) {
            val busy by draft.busy.collectAsStateWithLifecycle()
            val feedback by draft.message.collectAsStateWithLifecycle()
            Text("Provedor de roteiro", style = MaterialTheme.typography.titleMedium)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                targets.forEach { id ->
                    FilterChip(selected = target == id, onClick = { draft.changeTarget(id) },
                        enabled = !busy, modifier = Modifier.heightIn(min = 48.dp),
                        label = { Text(when(id) {
                            "auto" -> "Automático"
                            "groq" -> "Groq"
                            "openrouter" -> "OpenRouter"
                            "cerebras" -> "Cerebras"
                            else -> id
                        }) })
                }
            }
            Text("Automático alterna entre os modelos gratuitos habilitados na sua conta.",
                style = MaterialTheme.typography.bodySmall)
            if (target !in targets) Text("Selecione um provedor disponível.")
            if (prompt.trim().length > 90) Text("Resuma a ideia em até 90 caracteres.")
            Button(
                onClick = { draft.submit(api) },
                enabled = !busy && prompt.trim().length in 1..90 && target in targets,
                modifier = Modifier.fillMaxWidth()
            ) { Text(if (busy) "Enviando…" else "Gerar roteiro") }
            feedback?.let { Text(it) }
        }
    }
}
