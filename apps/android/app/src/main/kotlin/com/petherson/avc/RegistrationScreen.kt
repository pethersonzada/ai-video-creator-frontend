package com.petherson.avc

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp

@Composable internal fun RegistrationScreen(error:String?,onBack:()->Unit,onRegister:(String,String,String,String,Boolean)->Unit){
    var email by remember{mutableStateOf("")};var name by remember{mutableStateOf("")}
    var password by remember{mutableStateOf("")};var invite by remember{mutableStateOf("")}
    var confirm by remember{mutableStateOf("")};var keep by remember{mutableStateOf(false)}
    Page("Criar conta",onBack=onBack,backLabel="Voltar para Entrar"){
        Text("Seu acesso ao estúdio",style=MaterialTheme.typography.headlineSmall)
        Text("O cadastro exige um convite válido. A conta terá projetos e credenciais separados.",style=MaterialTheme.typography.bodyMedium)
        OutlinedTextField(name,{name=it.take(100)},Modifier.fillMaxWidth(),label={Text("Nome")},singleLine=true)
        OutlinedTextField(email,{email=it.take(254)},Modifier.fillMaxWidth(),label={Text("E-mail")},singleLine=true,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email))
        OutlinedTextField(password,{password=it.take(128)},Modifier.fillMaxWidth(),label={Text("Senha (12 caracteres ou mais)")},singleLine=true,visualTransformation=PasswordVisualTransformation(),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password))
        OutlinedTextField(confirm,{confirm=it.take(128)},Modifier.fillMaxWidth(),label={Text("Confirmar senha")},singleLine=true,visualTransformation=PasswordVisualTransformation(),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password))
        OutlinedTextField(invite,{invite=it.take(512)},Modifier.fillMaxWidth(),label={Text("Convite")},singleLine=true,visualTransformation=PasswordVisualTransformation(),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password))
        Row(Modifier.fillMaxWidth().heightIn(min=48.dp).toggleable(keep,role=Role.Checkbox,onValueChange={keep=it}),verticalAlignment=Alignment.CenterVertically){Checkbox(keep,null);Text("Manter sessão conectada")}
        if(confirm.isNotEmpty()&&confirm!=password)Text("As senhas não coincidem.",color=MaterialTheme.colorScheme.error)
        error?.let{Text(it,color=MaterialTheme.colorScheme.error)}
        PrimaryButton(onClick={onRegister(email,name,password,invite,keep);password="";confirm="";invite=""},enabled=name.trim().length>=2&&email.contains("@")&&password.length>=12&&password==confirm&&invite.isNotBlank(),modifier=Modifier.fillMaxWidth()){Text("Cadastrar")}
    }
}
