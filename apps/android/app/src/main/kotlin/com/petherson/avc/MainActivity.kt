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
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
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
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.activity.compose.LocalActivity
import com.petherson.avc.platform.JobNotifications
import com.petherson.avc.platform.NativeApi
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
    override fun onNewIntent(intent:Intent){super.onNewIntent(intent);if(AppSessionFactory.previewReady(application)&&!AppSessionFactory.isolated(application))handleReturn(intent)}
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
        if(!AppSessionFactory.previewReady(application)){
            setContent{AtelierTheme{AppSessionFactory.demo()}}
            return
        }
        setContent { AtelierTheme {
            SessionGate(session)
        } }
        if(!AppSessionFactory.isolated(application))handleReturn(intent)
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
internal fun NativeUi(draft: DraftViewModel = viewModel(), api: ProductionRepository? = null, onLogout: (() -> Unit)? = null, account: Account? = null, googleAccount: (@Composable () -> Unit)? = null, demonstration:Boolean=false,demoPoster:androidx.compose.ui.graphics.ImageBitmap?=null,demoExampleId:String?=null) {
    val sending by draft.busy.collectAsStateWithLifecycle()
    val nav = rememberNavController()
    val activity = LocalActivity.current as? MainActivity
    val media=remember(account?.accountId){StudioMediaCache()}
    DisposableEffect(media){onDispose{media.clear()}}
    fun openJob(id:String) {
        android.util.Log.w("AVC-stage","workspace_open_requested")
        val destination="production/"+android.net.Uri.encode(id)
        if(nav.currentBackStackEntry?.destination?.route=="production/{jobId}"){
            if(nav.currentBackStackEntry?.arguments?.getString("jobId")==id)return
            // Replace only the active production, retaining the Studio beneath it.
            // Do not navigate to Studio then immediately replace it during a stage transition.
            nav.navigate(destination){popUpTo(Tab.Studio.route){inclusive=false}}
        }else{
            nav.navigate(Tab.Studio.route){popUpTo(nav.graph.findStartDestination().id);launchSingleTop=true}
            nav.navigate(destination)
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
    val productionRoute=route?.startsWith("production/")==true
    val selected = if(productionRoute)Tab.Studio else Tab.entries.firstOrNull { it.route == route } ?: Tab.Account
    CompositionLocalProvider(LocalStudioMedia provides media) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
    val expanded=maxWidth>=840.dp
    val keyboardVisible=WindowInsets.ime.getBottom(LocalDensity.current)>0
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets.safeDrawing,
        topBar = { if(demonstration)Surface(color=MaterialTheme.colorScheme.secondaryContainer){
            Text("DEMONSTRAÇÃO LOCAL · dados simulados\nSem geração real ou acesso ao servidor",Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top+WindowInsetsSides.Horizontal)).padding(horizontal=16.dp,vertical=6.dp),style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.onSecondaryContainer)
        } },
        bottomBar = {
            if(!expanded && !keyboardVisible && !productionRoute) Surface(color=MaterialTheme.colorScheme.background) {
                Column(Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom+WindowInsetsSides.Horizontal))){
                    HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
                    Row(Modifier.fillMaxWidth().selectableGroup(),horizontalArrangement=Arrangement.SpaceEvenly) {
                        Tab.entries.forEach{tab->
                            Column(Modifier.weight(1f).heightIn(min=58.dp).selectable(selected==tab,role=Role.Tab,onClick={
                                nav.navigate(tab.route){popUpTo(nav.graph.findStartDestination().id);launchSingleTop=true}
                            }),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(3.dp)){
                                Box(Modifier.width(28.dp).height(2.dp).background(if(selected==tab)MaterialTheme.colorScheme.primary else androidx.compose.ui.graphics.Color.Transparent))
                                Spacer(Modifier.height(3.dp))
                                Icon(tab.icon,null,tint=if(selected==tab)MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
                                Text(tab.label,style=MaterialTheme.typography.labelSmall,color=if(selected==tab)MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            }
        }
    ) { padding ->
        Row(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding)) {
        if(expanded && !productionRoute) NavigationRail(containerColor=MaterialTheme.colorScheme.surfaceContainerLow,windowInsets=WindowInsets(0,0,0,0)) {
            Tab.entries.forEach { tab -> NavigationRailItem(selected=selected==tab,onClick={nav.navigate(tab.route){popUpTo(nav.graph.findStartDestination().id);launchSingleTop=true}},icon={Icon(tab.icon,null)},label={Text(tab.label)}) }
        }
        NavHost(
            navController = nav,
            startDestination = Tab.Create.route,
            modifier = Modifier.weight(1f).fillMaxHeight(),
            enterTransition = { fadeIn(tween(motionMillis(LayoutTokens.routeTransitionMillis))) },
            exitTransition = { fadeOut(tween(motionMillis(LayoutTokens.routeTransitionMillis))) }
        ) {
            composable(Tab.Create.route) { CreateScreen(draft, api, ::openJob, demonstration,demoPoster,demoExampleId) }
            composable(Tab.Studio.route) {
                Page("Estúdio") {
                    if(api is NativeApi)PendingRecoveryPanel(api,::openJob)
                    if (api == null) Text("Abra um projeto existente para revisar cenas e produções.")
                    else JobList(api,onOpen=::openJob,demoPoster=demoPoster)
                    HorizontalDivider()
                    LocalVideoPanel()
                }
            }
            composable("production/{jobId}") { entry ->
                val originalId=entry.arguments?.getString("jobId")
                // One production workspace per navigation entry; following a child stage is local state,
                // not a second navigation operation. The selected stage survives recreation.
                var id by rememberSaveable(originalId){mutableStateOf(originalId)}
                val actions=remember(id){mutableStateOf<ExportFooter?>(null)}
                val scriptActions=remember(id){mutableStateOf<ScriptReviewFooter?>(null)}
                val scriptFooter=scriptActions.value
                val footer=actions.value
                val productionFooter: (@Composable () -> Unit)? = if(scriptFooter!=null) {
                    {
                        ActionBar{
                            TertiaryButton(onClick=scriptFooter.onRestore,enabled=scriptFooter.restoreEnabled,modifier=Modifier.weight(1f)){Text("Restaurar original")}
                            SecondaryButton(onClick=scriptFooter.onReview,enabled=scriptFooter.reviewEnabled,modifier=Modifier.weight(1f)){Text("Revisar")}
                        }
                    }
                } else if(footer==null)null else {
                    {
                        ActionBar{
                            footer.onReview?.let{review->SecondaryButton(onClick=review,enabled=footer.enabled){Text("Revisar cenas")}}
                            PrimaryButton(onClick=footer.onExport,enabled=footer.enabled,modifier=Modifier.weight(1f)){Text("Exportar MP4")}
                        }
                    }
                }
                LaunchedEffect(id){android.util.Log.w("AVC-stage","workspace_active_recomposed")}
                key(id){
                    CompositionLocalProvider(LocalProductionFooter provides actions,LocalScriptReviewFooter provides scriptActions){
                        Page("Produção",onBack={nav.popBackStack()},backLabel="Voltar ao Estúdio",compactHeader=true,
                            footer=productionFooter) {
                            val current=id
                            if(api is NativeApi)PendingRecoveryPanel(api){next->id=next}
                            if(api!=null&&current!=null)JobList(api,requestedJob=current,onOpen={next->android.util.Log.w("AVC-stage","stage_callback_invoked");id=next;android.util.Log.w("AVC-stage","workspace_active_updated")},onBack={nav.popBackStack()})
                            else EmptyStudio("Produção indisponível","Volte ao Estúdio e selecione uma produção.")
                        }
                    }
                }
            }
            composable(Tab.Projects.route) {
                Page("Projetos") { if (api == null) Text("Nenhum projeto carregado.") else ProjectList(api,onOpenJob=::openJob) }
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
                    onLogout?.let { action -> var confirm by remember{mutableStateOf(false)}; DestructiveButton(onClick={confirm=true}){Text("Sair da conta")};if(confirm)AlertDialog(onDismissRequest={confirm=false},title={Text("Sair da conta?")},text={Text("Seus projetos permanecem salvos na conta.")},confirmButton={DestructiveButton(onClick={confirm=false;action()}){Text("Sair")}},dismissButton={TertiaryButton(onClick={confirm=false}){Text("Manter")}}) }
                }
            }
            sections.forEachIndexed { index, title ->
                composable("account/$index") {
                    Page(title, onBack={nav.popBackStack()}) {
                        when {
                            index == 0 && account != null -> {
                                ListItem(headlineContent = { Text(account.displayName ?: account.username) },
                                    supportingContent = { Text(account.username) },leadingContent={Icon(Icons.Default.Person,"Identidade da conta")})
                                account.email?.let { email ->
                                    ListItem(headlineContent = { Text("E-mail") }, supportingContent = { Text(email) },leadingContent={Icon(Icons.Default.Email,null)})
                                }
                            }
                            index == 1 && demonstration -> Text("Sem conta ou senha real. A demonstração funciona apenas no aparelho.")
                            index == 1 -> googleAccount?.invoke()
                            index == 2 && demonstration -> { Text("Provedores disponíveis na versão real");Text("Groq · OpenRouter · Cerebras");Text("Nenhuma credencial ou chamada de rede é usada nesta demonstração.") }
                            index == 2 && api != null -> ProviderList(api)
                            index == 5 -> AppearanceSettings()
                            index == 4 && demonstration -> Text("Notificações remotas desativadas na demonstração.")
                            index == 4 && account != null -> NotificationSettings(account.accountId, ::openJob)
                            index == 6 && demonstration -> Text("Canal estável inacessível pela demonstração.")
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
}

@Composable
internal fun Page(title: String, onBack:(()->Unit)?=null, footer:(@Composable ()->Unit)?=null, backLabel:String="Voltar para Minha conta",compactHeader:Boolean=false, content: @Composable ColumnScope.() -> Unit) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = LayoutTokens.maxWidth).fillMaxSize()) {
            Row(Modifier.fillMaxWidth().padding(horizontal=LayoutTokens.section,vertical=12.dp),verticalAlignment=Alignment.CenterVertically) {
                onBack?.let{IconButton(onClick=it){Icon(Icons.Default.ArrowBack,backLabel)}}
                Text(title,Modifier.weight(1f).semantics{heading()},style=if(compactHeader)MaterialTheme.typography.titleLarge else MaterialTheme.typography.headlineLarge)
            }
            Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal=LayoutTokens.section).padding(top=4.dp,bottom=24.dp),
                verticalArrangement = Arrangement.spacedBy(LayoutTokens.gap), content = content)
            footer?.let { it() }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CreateScreen(draft: DraftViewModel, api: ProductionRepository?, onOpen:(String)->Unit, demonstration:Boolean=false,demoPoster:androidx.compose.ui.graphics.ImageBitmap?=null,demoExampleId:String?=null) {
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
            ActionBar {
                if(!demonstration)Text("Cota de IA\nEstimativa indisponível",Modifier.width(104.dp),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                PrimaryButton(onClick={draft.submit(api)},enabled=prompt.trim().length in 1..90&&target in targets,loading=busy,modifier=Modifier.weight(1f)) {
                    Icon(Icons.Default.PlayArrow,null,modifier=Modifier.size(18.dp));Spacer(Modifier.width(8.dp));Text(if(busy)"Criando roteiro…" else if(demonstration)"Simular roteiro" else "Gerar roteiro")
                }
            }
        }
    }
    val focusManager=LocalFocusManager.current
    Page("Criar vídeo",footer=footer,compactHeader=true) {
        if(api is NativeApi)PendingRecoveryPanel(api,onOpen)
        Text(if(demonstration)"Da ideia à cena" else "Qual é a próxima história?",style=MaterialTheme.typography.displaySmall)
        if(demonstration)Text("Crie um roteiro, revise e organize os planos.",style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
        StudioTimeline("outline")
        Surface(color=MaterialTheme.colorScheme.surfaceContainer,shape=MaterialTheme.shapes.medium,modifier=Modifier.fillMaxWidth()) {
            Column {
                Box(Modifier.fillMaxWidth().height(3.dp).background(MaterialTheme.colorScheme.primary))
                Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(6.dp)) {
                    Text("Ideia do vídeo",style=MaterialTheme.typography.titleSmall)
                    BasicTextField(value=prompt,onValueChange=draft::changePrompt,
                        modifier=Modifier.fillMaxWidth().heightIn(min=76.dp).semantics{contentDescription="Ideia do vídeo"},
                        textStyle=MaterialTheme.typography.bodyLarge.copy(color=MaterialTheme.colorScheme.onSurface,fontSize=17.sp),
                        cursorBrush=SolidColor(MaterialTheme.colorScheme.primary),maxLines=5,
                        keyboardOptions=KeyboardOptions(imeAction=ImeAction.Done),keyboardActions=KeyboardActions(onDone={focusManager.clearFocus()}),decorationBox={inner->
                            Box{if(prompt.isEmpty())Text("Uma estação isolada recebe um sinal misterioso…",style=MaterialTheme.typography.bodyLarge,color=MaterialTheme.colorScheme.onSurfaceVariant);inner()}
                        })
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
                        Text(if(demonstration)"Edite antes de simular as cenas." else "Você poderá revisar o roteiro",Modifier.weight(1f),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("${prompt.length}/90",style=MaterialTheme.typography.bodySmall,color=if(prompt.length>90)MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)) {
            SectionTitle("Duração")
            SegmentedControl(listOf(30,60,90),duration,draft::changeDuration,{"$it s"},Modifier.weight(1f))
        }
        SectionTitle("Estilo da história")
        FlowRow(horizontalArrangement=Arrangement.spacedBy(6.dp)) {
            listOf("Documentário","Suspense","Aventura").forEach { option ->
                SelectionChip(selected=style==option,onClick={draft.changeStyle(option)},label={Text(option)})
            }
        }
        TertiaryButton(onClick={advanced=!advanced},modifier=Modifier.fillMaxWidth()){
            Text(if(advanced)"Ocultar opções avançadas" else "Opções avançadas",Modifier.weight(1f))
            Icon(if(advanced)Icons.Default.KeyboardArrowUp else Icons.Default.KeyboardArrowDown,null)
        }
        androidx.compose.animation.AnimatedVisibility(advanced) {
            Column(verticalArrangement=Arrangement.spacedBy(12.dp)) {
                SectionTitle("Partes")
                Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
                    SecondaryButton(onClick={draft.changeParts(parts-1)},enabled=parts>1){Text("−")}
                    Text(parts.toString(),style=MaterialTheme.typography.titleLarge)
                    SecondaryButton(onClick={draft.changeParts(parts+1)},enabled=parts<8){Text("+")}
                }
                SectionTitle("Provedor de roteiro")
                FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    targets.forEach { id -> SelectionChip(selected=target==id,onClick={draft.changeTarget(id)},enabled=!busy,
                        label={Text(when(id){"auto"->"Automático";"groq"->"Groq";"openrouter"->"OpenRouter";"cerebras"->"Cerebras";else->id})}) }
                }
                Text(if(demonstration)"Somente simulação local, sem provedor." else "Use os modelos gratuitos habilitados na sua conta.",style=MaterialTheme.typography.bodySmall)
            }
        }
        if(demonstration&&demoExampleId!=null){
            SectionTitle("Filme de exemplo")
            ProductionCover("Sinal no farol","MP4 real · 34 s · 720p","render",onClick={onOpen(demoExampleId)},poster=demoPoster,actionLabel="Assistir exemplo")
            Text("Produzido anteriormente. Não corresponde ao roteiro simulado.",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if(target !in targets) Text("Selecione um provedor disponível em Opções avançadas.",color=MaterialTheme.colorScheme.error)
        if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
        feedback?.let{Text(it,color=MaterialTheme.colorScheme.onSurfaceVariant)}
    }
}
