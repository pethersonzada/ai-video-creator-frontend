package com.petherson.avc

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.petherson.avc.platform.NativeApi
import com.petherson.avc.platform.PendingOperationInfo
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** This surface only exists for a durable operation which has not yet been opened. */
@Composable
internal fun PendingRecoveryPanel(api:NativeApi,onOpen:(String)->Unit) {
    val revision by api.pendingChanges.collectAsStateWithLifecycle()
    var records by remember(api){mutableStateOf<List<PendingOperationInfo>>(emptyList())}
    var message by remember(api){mutableStateOf<String?>(null)}
    var busy by remember(api){mutableStateOf(false)}
    var retry by remember(api){mutableStateOf<PendingOperationInfo?>(null)}
    val scope=rememberCoroutineScope()
    LaunchedEffect(api,revision) {
        try{records=api.pendingOperations()}
        catch(e:CancellationException){throw e}
        catch(_:Exception){message="Não foi possível ler as operações salvas."}
    }
    LaunchedEffect(api) {
        try {
            // On reopen, reconcile without starting any provider work.
            api.pendingOperations().filter{it.jobId==null}.forEach{api.recoverPending(it.key)}
        }catch(e:CancellationException){throw e}
        catch(_:Exception){message="Consulta indisponível. As operações continuam salvas."}
    }
    if(records.isEmpty()) {
        message?.let{Text(it,style=MaterialTheme.typography.bodySmall)}
        return
    }
    Text("Operações pendentes de confirmação",style=MaterialTheme.typography.titleMedium)
    for(record in records)key(record.key) {
        Column(verticalArrangement=Arrangement.spacedBy(4.dp)){
            Text(when(record.operation){"outline"->"Roteiro";"episode"->"Storyboard";"scene"->"Revisão de cena";else->"Ideia"},style=MaterialTheme.typography.titleSmall)
            val job=record.jobId
            if(job!=null){
                Text("Produção localizada. Abra para acompanhar o estado.")
                SecondaryButton(onClick={onOpen(job)},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text("Abrir produção existente")}
            }else{
                Text("O envio pode ter sido aceito. Consulte antes de solicitar outro processamento.")
                SecondaryButton(onClick={
                    busy=true;message=null
                    scope.launch{
                        try{
                            val found=api.recoverPending(record.key)
                            message=if(found==null)"Não localizada nesta consulta. A confirmação pode estar em trânsito." else "Produção localizada."
                        }catch(e:CancellationException){throw e}
                        catch(_:Exception){message="Consulta sem resposta. A operação permanece salva."}
                        finally{busy=false}
                    }
                },enabled=!busy,modifier=Modifier.fillMaxWidth()){Text("Consultar operação")}
                TertiaryButton(onClick={retry=record},enabled=!busy){Text("Autorizar reenvio com a mesma chave")}
            }
        }
    }
    message?.let{Text(it,style=MaterialTheme.typography.bodySmall)}
    retry?.let{record->
        AlertDialog(onDismissRequest={retry=null},title={Text("Confirmar reenvio?")},
            text={Text("Primeiro consultaremos a tarefa existente. Se ela ainda não for localizada, enviaremos exatamente a solicitação salva, com a mesma chave. Uma nova geração poderá consumir sua cota gratuita se o envio anterior não tiver sido aceito.")},
            confirmButton={PrimaryButton(onClick={
                retry=null;busy=true;message=null
                scope.launch{
                    try{val job=api.retryPending(record.key);onOpen(job.id)}
                    catch(e:CancellationException){throw e}
                    catch(_:Exception){message="Confirmação ainda pendente. Consulte novamente."}
                    finally{busy=false}
                }
            }){Text("Confirmar reenvio")}},
            dismissButton={TertiaryButton(onClick={retry=null}){Text("Cancelar")}})
    }
}
