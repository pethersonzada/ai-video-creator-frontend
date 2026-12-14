package com.petherson.avc

import android.os.Bundle
import android.content.Intent
import androidx.activity.viewModels
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.activity.compose.LocalActivity
import com.petherson.avc.platform.JobNotifications
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.*
import androidx.navigation.NavGraph.Companion.findStartDestination
import com.petherson.avc.contracts.Account
import com.petherson.avc.contracts.ProductionRepository

class MainActivity : ComponentActivity() {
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
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (android.os.Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
        setContent { AtelierTheme {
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
internal fun NativeUi(draft: DraftViewModel = viewModel(), api: ProductionRepository? = null, onLogout: (() -> Unit)? = null, account: Account? = null, googleAccount: (@Composable () -> Unit)? = null) {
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
    val route = nav.currentBackStackEntryAsState().value?.destination?.route
    val selected = Tab.entries.firstOrNull { it.route == route } ?: Tab.Account
    BoxWithConstraints(Modifier.fillMaxSize()) {
    val expanded=maxWidth>=840.dp
    val keyboardVisible=WindowInsets.ime.getBottom(LocalDensity.current)>0
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets.safeDrawing,
        bottomBar = {
            if(!expanded && !keyboardVisible) NavigationBar(
                containerColor=MaterialTheme.colorScheme.surfaceContainerLow,
                tonalElevation=0.dp,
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
                        colors=NavigationBarItemDefaults.colors(indicatorColor=MaterialTheme.colorScheme.primaryContainer,selectedIconColor=MaterialTheme.colorScheme.onPrimaryContainer,selectedTextColor=MaterialTheme.colorScheme.primary),
                        label = { Text(tab.label) }
                    )
                }
            }
        }
    ) { padding ->
        Row(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding)) {
        if(expanded) NavigationRail(containerColor=MaterialTheme.colorScheme.surfaceContainerLow,windowInsets=WindowInsets(0,0,0,0)) {
            Tab.entries.forEach { tab -> NavigationRailItem(selected=selected==tab,onClick={nav.navigate(tab.route){popUpTo(nav.graph.findStartDestination().id);launchSingleTop=true}},icon={Icon(tab.icon,null)},label={Text(tab.label)}) }
        }
        NavHost(
            navController = nav,
            startDestination = Tab.Create.route,
            modifier = Modifier.weight(1f).fillMaxHeight(),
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
                    Row(Modifier.fillMaxWidth().padding(vertical=8.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)) {
                        Box(Modifier.size(52.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primaryContainer),contentAlignment=Alignment.Center) {
                            Text((account?.displayName?:account?.username?:"A").take(1).uppercase(),style=MaterialTheme.typography.headlineMedium,color=MaterialTheme.colorScheme.onPrimaryContainer)
                        }
                        Column(Modifier.weight(1f)){Text(account?.displayName?:account?.username?:"Sua conta",style=MaterialTheme.typography.titleLarge);account?.email?.let{Text(it,style=MaterialTheme.typography.bodySmall)}}
                    }
                    val icons=listOf(Icons.Default.Person,Icons.Default.Lock,Icons.Default.Settings,Icons.Default.Info,Icons.Default.Notifications,Icons.Default.Settings,Icons.Default.Refresh,Icons.Default.Info)
                    val detail=listOf("Seus dados","Senha e Google","Chaves e modelos","Limites gratuitos","Avisos de produção","Tema e tela","Versão e canal","Informações")
                    sections.forEachIndexed { index, title ->
                        if(index==0)SectionTitle("Conta e acesso")
                        if(index==2)SectionTitle("Produção")
                        if(index==4)SectionTitle("Aplicativo")
                        StudioRow(title,detail[index],icons[index],onClick={nav.navigate("account/$index")})
                    }
                    onLogout?.let { action -> TextButton(onClick=action){Text("Sair da conta",color=MaterialTheme.colorScheme.error)} }
                }
            }
            sections.forEachIndexed { index, title ->
                composable("account/$index") {
                    Page(title, onBack={nav.popBackStack()}) {
                        when {
                            index == 0 && account != null -> {
                                ListItem(headlineContent = { Text(account.displayName ?: account.username) },
                                    supportingContent = { Text(account.username) })
                                account.email?.let { email ->
                                    ListItem(headlineContent = { Text("E-mail") }, supportingContent = { Text(email) })
                                }
                            }
                            index == 1 -> googleAccount?.invoke()
                            index == 2 && api != null -> ProviderList(api)
                            index == 5 -> AppearanceSettings()
                            index == 4 && account != null -> NotificationSettings(account.accountId, ::openJob)
                            index == 6 -> UpdateSettingsScreen(canInstall = !sending)
                            index == 3 && api != null -> UsagePanel(api)
                            index == 7 -> { FilmMark();Text("AI Video Creator",style=MaterialTheme.typography.titleLarge);Text("Estúdio audiovisual para Android");Text("Versão 33",style=MaterialTheme.typography.bodySmall) }
                            else -> EmptyStudio("Nenhum dado disponível","Entre na sua conta para ver esta seção.")
                        }
                    }
                }
            }
        }
        }
    }
    }
}

@Composable
internal fun Page(title: String, onBack:(()->Unit)?=null, footer:(@Composable ()->Unit)?=null, content: @Composable ColumnScope.() -> Unit) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = LayoutTokens.maxWidth).fillMaxSize()) {
            Row(Modifier.fillMaxWidth().padding(horizontal=LayoutTokens.section,vertical=12.dp),verticalAlignment=Alignment.CenterVertically) {
                onBack?.let{IconButton(onClick=it){Icon(Icons.Default.ArrowBack,"Voltar para Minha conta")}}
                Text(title,Modifier.weight(1f).semantics{heading()},style=MaterialTheme.typography.headlineLarge)
            }
            Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal=LayoutTokens.section).padding(top=4.dp,bottom=24.dp),
                verticalArrangement = Arrangement.spacedBy(LayoutTokens.gap), content = content)
            footer?.let { Surface(color=MaterialTheme.colorScheme.surfaceContainerLow,modifier=Modifier.fillMaxWidth()) { Column(Modifier.padding(horizontal=LayoutTokens.section,vertical=12.dp)){it()} } }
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
    val busy by draft.busy.collectAsStateWithLifecycle()
    val feedback by draft.message.collectAsStateWithLifecycle()
    var advanced by rememberSaveable { mutableStateOf(false) }
    val footer: (@Composable ()->Unit)? = if(api==null)null else {
        {
            Button(onClick={draft.submit(api)},enabled=!busy&&prompt.trim().length in 1..90&&target in targets,
                modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),shape=MaterialTheme.shapes.medium) {
                Icon(Icons.Default.PlayArrow,null);Spacer(Modifier.width(8.dp));Text(if(busy)"Criando roteiro…" else "Gerar roteiro")
            }
        }
    }
    Page("Criar vídeo",footer=footer) {
        StudioTimeline("outline")
        Text("Dê vida à sua ideia",style=MaterialTheme.typography.displaySmall)
        Text("Do roteiro ao vídeo, em três etapas.",color=MaterialTheme.colorScheme.onSurfaceVariant)
        OutlinedTextField(value=prompt,onValueChange=draft::changePrompt,modifier=Modifier.fillMaxWidth(),
            label={Text("Ideia do vídeo")},placeholder={Text("Uma estação isolada recebe um sinal misterioso…")},
            supportingText={Text("${prompt.length}/90")},minLines=3,maxLines=5,isError=prompt.length>90,shape=MaterialTheme.shapes.medium)
        SectionTitle("Duração")
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
            listOf(30,60,90).forEach { seconds ->
                if(duration==seconds) Button(onClick={draft.changeDuration(seconds)},modifier=Modifier.weight(1f),shape=MaterialTheme.shapes.small,contentPadding=PaddingValues(horizontal=6.dp,vertical=8.dp)){Text("$seconds s")}
                else OutlinedButton(onClick={draft.changeDuration(seconds)},modifier=Modifier.weight(1f),shape=MaterialTheme.shapes.small,contentPadding=PaddingValues(horizontal=6.dp,vertical=8.dp)){Text("$seconds s")}
            }
        }
        SectionTitle("Estilo")
        FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
            listOf("Documentário","Suspense","Aventura").forEach { option ->
                FilterChip(selected=style==option,onClick={draft.changeStyle(option)},label={Text(option)},modifier=Modifier.heightIn(min=48.dp))
            }
        }
        HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
        TextButton(onClick={advanced=!advanced}){Text(if(advanced)"Ocultar opções avançadas" else "Opções avançadas");Icon(if(advanced)Icons.Default.KeyboardArrowUp else Icons.Default.KeyboardArrowDown,null)}
        androidx.compose.animation.AnimatedVisibility(advanced) {
            Column(verticalArrangement=Arrangement.spacedBy(12.dp)) {
                SectionTitle("Partes")
                Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
                    OutlinedButton(onClick={draft.changeParts(parts-1)},enabled=parts>1){Text("−")}
                    Text(parts.toString(),style=MaterialTheme.typography.titleLarge)
                    OutlinedButton(onClick={draft.changeParts(parts+1)},enabled=parts<8){Text("+")}
                }
                SectionTitle("Provedor de roteiro")
                FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    targets.forEach { id -> FilterChip(selected=target==id,onClick={draft.changeTarget(id)},enabled=!busy,
                        label={Text(when(id){"auto"->"Automático";"groq"->"Groq";"openrouter"->"OpenRouter";"cerebras"->"Cerebras";else->id})}) }
                }
                Text("Use os modelos gratuitos habilitados na sua conta.",style=MaterialTheme.typography.bodySmall)
            }
        }
        if(target !in targets) Text("Selecione um provedor disponível em Opções avançadas.",color=MaterialTheme.colorScheme.error)
        if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
        feedback?.let{Text(it,color=MaterialTheme.colorScheme.onSurfaceVariant)}
    }
}
