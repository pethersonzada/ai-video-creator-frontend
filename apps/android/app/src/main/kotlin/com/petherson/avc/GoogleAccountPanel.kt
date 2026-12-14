package com.petherson.avc

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.JsonPrimitive

@Composable
internal fun GoogleReturnRecovery(onReturn:(String)->Unit, modifier:Modifier=Modifier) {
    var open by remember { mutableStateOf(false) }
    var value by remember { mutableStateOf("") }
    TertiaryButton(onClick={open=true},modifier=modifier) { Text("O Google não voltou ao aplicativo?") }
    if(open) AlertDialog(onDismissRequest={value="";open=false},title={Text("Concluir login Google")},
        text={Column(verticalArrangement=Arrangement.spacedBy(12.dp)){
            Text("Na página de retorno do Google, toque e segure o link Voltar ao aplicativo Android. Copie o endereço do link e cole aqui.")
            OutlinedTextField(value,{value=it.take(8192)},label={Text("Endereço de retorno")},singleLine=true,
                visualTransformation=PasswordVisualTransformation(),modifier=Modifier.fillMaxWidth())
        }},confirmButton={TertiaryButton(enabled=value.isNotBlank(),onClick={val link=value.trim();value="";open=false;onReturn(link)}){Text("Concluir")}},
        dismissButton={TertiaryButton(onClick={value="";open=false}){Text("Cancelar")}})
}

@Composable
internal fun GoogleAccountPanel(session:SessionViewModel,error:String?,busy:Boolean,modifier:Modifier=Modifier) {
    val context=LocalContext.current
    var linked by remember { mutableStateOf<Boolean?>(null) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var edit by remember { mutableStateOf(false) }
    var refresh by remember { mutableIntStateOf(0) }
    var failed by remember { mutableStateOf(false) }
    LaunchedEffect(busy,refresh) {
        try {
            val profile=session.api.googleProfile()
            linked=(profile["linked"] as? JsonPrimitive)?.content=="true"
            email=(profile["email"] as? JsonPrimitive)?.content.orEmpty()
            failed=false
        } catch(e:CancellationException){throw e}
        catch(_:Exception){failed=true}
    }
    Column(modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(12.dp)) {
        Text("Conta Google",style=MaterialTheme.typography.titleLarge)
        when(linked) {
            true -> Text("Vinculada"+email.takeIf{it.isNotBlank()}?.let{": "+it}.orEmpty())
            false -> {Text("Vincule seu Google à conta atual para entrar sem perder projetos ou credenciais.")
                PrimaryButton(onClick={edit=true},enabled=!busy){Text("Vincular Google")}}
            null -> if(!failed) LinearProgressIndicator(Modifier.fillMaxWidth())
        }
        if(failed) TertiaryButton(onClick={refresh++}){Text("Tentar novamente")}
        GoogleReturnRecovery(onReturn={ session.googleReturn(android.net.Uri.parse(it)) })
        error?.let{Text(it,color=MaterialTheme.colorScheme.error)}
    }
    if(edit) AlertDialog(onDismissRequest={password="";edit=false},title={Text("Confirme sua senha")},
        text={OutlinedTextField(password,{password=it},label={Text("Senha da conta")},singleLine=true,
            visualTransformation=PasswordVisualTransformation(),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password))},
        confirmButton={TertiaryButton(enabled=password.isNotEmpty()&&!busy,onClick={val secret=password;password="";edit=false;session.googleLink(secret){context.startActivity(it)}}){Text("Continuar")}},
        dismissButton={TertiaryButton(onClick={password="";edit=false}){Text("Cancelar")}})
}
