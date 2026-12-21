const sleep=(ms,signal)=>new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(signal.reason);return;}
  const abort=()=>{clearTimeout(timer);reject(signal.reason);};
  const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},ms);
  signal?.addEventListener('abort',abort,{once:true});
});
const terminal=new Set(['succeeded','failed','cancelled','interrupted']);
const activeStates=new Set(['queued','running','cancel_requested']);
const codeMessages={
  rate_limit:'Limite do provedor atingido. Aguarde a cota retornar ou selecione outro provedor gratuito configurado.',
  invalid_storyboard:'O provedor retornou um roteiro fora do formato aceito. Revise o tema ou tente outro modelo.',
  incomplete_output:'A resposta do provedor veio incompleta. Reduza a duração ou tente outro modelo.',
  circuit_open:'Provedor temporariamente bloqueado após falhas. Aguarde antes de tentar novamente.',
  production_contract_invalid:'A direção de cena não atende ao contrato de produção.',
  request_rejected:'O provedor rejeitou o pedido. Revise o tema e a configuração.',
  render_root_not_configured:'Renderização no servidor indisponível. Use um dispositivo compatível.'
};
export function jobErrorMessage(code){return codeMessages[code]||'Não foi possível concluir a tarefa. Consulte o histórico.';}
function issue(message,id,recoverable=false){
  const error=new Error(message);
  error.jobWait=true;error.jobId=id;error.recoverable=recoverable;
  return error;
}
const transient=e=>e?.name==='TypeError'||e?.name==='TimeoutError'||[408,429].includes(e?.httpStatus)||e?.httpStatus>=500;
const validJob=(job,id)=>job&&typeof job.id==='string'&&job.id.length>0&&job.id.length<=100&&(!id||job.id===id)&&(terminal.has(job.status)||activeStates.has(job.status));
export const cancelJobFromUser=controller=>controller?.abort(new DOMException('Cancelamento solicitado pelo usuário.','ForewordUserCancellation'));

export async function waitJob(api,body,status,signal,{resumeId,idempotencyKey,lookup=false,submitPath='/api/jobs',pollMs=2000,maxWaitMs=12*60*1000,maxPollFailures=4}={}){
  if(!['/api/jobs','/api/production/jobs'].includes(submitPath))throw Error('Rota de criação inválida.');
  let job,id=resumeId;
  const ambiguous=message=>Object.assign(issue(message,undefined,true),{idempotencyKey,ambiguous:true});
  const route=()=>'/api/jobs/'+encodeURIComponent(id);
  const deadline=Date.now()+maxWaitMs;
  try{
    signal?.throwIfAborted();
    if(!id){
      // A POST whose response is lost may have succeeded. Never retry it automatically.
      try{job=lookup?await api('/api/jobs/by-idempotency/'+encodeURIComponent(idempotencyKey)):await api(submitPath,body,{idempotencyKey});}
      catch(error){
        signal?.throwIfAborted();
        if(!lookup&&error?.httpStatus>=400&&error.httpStatus<500&&!transient(error))throw error;
        throw ambiguous(lookup?'Tarefa ainda não confirmada. Consulte o histórico ou tente recuperar novamente; nenhum novo pedido foi enviado.':'Não foi possível confirmar a criação. Recupere a mesma tarefa ou consulte o histórico.');
      }
      if(!validJob(job))throw ambiguous('Resposta de criação inválida. Recupere a mesma tarefa ou consulte o histórico.');
      id=job.id;
    }
    let failures=0,delay=pollMs;
    while(Date.now()<deadline){
      signal?.throwIfAborted();
      if(job){
        status('Tarefa '+id.slice(0,8)+' · '+({queued:'na fila',running:'em execução',cancel_requested:'cancelamento solicitado',succeeded:'concluída',failed:'falhou',cancelled:'cancelada',interrupted:'interrompida'}[job.status]));
        if(job.status==='succeeded')return job;
        if(terminal.has(job.status))throw issue(job.status==='failed'?jobErrorMessage(job.errorCode):'Tarefa '+(job.status==='cancelled'?'cancelada.':'interrompida.'),id);
        await sleep(Math.min(delay,Math.max(0,deadline-Date.now())),signal);
      }
      try{
        const current=await api(route());
        if(!validJob(current,id))throw issue('Resposta de acompanhamento inválida. Consulte o histórico; a tarefa não foi cancelada.',id,true);
        job=current;failures=0;delay=pollMs;
      }catch(error){
        signal?.throwIfAborted();
        if(!transient(error)||++failures>=maxPollFailures)throw issue('Acompanhamento indisponível. A tarefa não foi cancelada; consulte o histórico ou retome este pedido.',id,true);
        status('Conexão instável · tentando recuperar a tarefa '+id.slice(0,8)+' ('+failures+'/'+maxPollFailures+')');
        delay=Math.min(10000,pollMs*2**failures);
        await sleep(Math.min(delay,Math.max(0,deadline-Date.now())),signal);
        job=undefined;
      }
    }
    throw issue('Limite de espera local atingido. A tarefa não foi cancelada pelo aplicativo; retome o pedido ou consulte o histórico.',id,true);
  }catch(error){
    // Only explicit cancellation can mutate a server job. Transport and
    // deadline failures are read-only and preserve the ID for reattachment.
    if(signal?.reason?.name==='ForewordUserCancellation'&&id&&!terminal.has(job?.status)){
      try{
        const result=await api(route()+'/cancel',{});
        if(result?.status==='cancelled')throw issue('Tarefa cancelada no servidor.',id);
        if(result?.status==='cancel_requested')throw issue('Cancelamento solicitado. Acompanhe a confirmação no histórico.',id,true);
        if(result?.status==='succeeded')throw issue('A tarefa já foi concluída. Abra o resultado no histórico.',id,true);
        throw issue('Cancelamento não confirmado. Consulte o histórico.',id,true);
      }catch(e){if(e?.jobWait)throw e;throw issue('Não foi possível confirmar o cancelamento. Consulte o histórico.',id,true);}
    }
    throw error;
  }
}
// One tracker per authenticated feature/session; never persist private prompts or IDs in browser storage.
export function createJobTracker({keyFactory=()=>crypto.randomUUID()}={}){
  const pending=new Map();let generation=0;
  return {
    clear(){pending.clear();generation++;},
    async run(api,body,status,signal,{submitPath='/api/jobs',...options}={}){
      signal?.throwIfAborted();
      const epoch=generation, fingerprint=submitPath+'\n'+JSON.stringify(body);
      let entry=pending.get(fingerprint);
      if(!entry){
        if(pending.size>=32)throw Error('Há tarefas pendentes. Consulte o histórico antes de iniciar outra.');
        entry={key:keyFactory(),running:false,lookup:false};
        pending.set(fingerprint,entry);
      }
      if(entry.running)throw Error('Já existe um acompanhamento para esse pedido.');
      entry.running=true;
      const guard=()=>{if(epoch!==generation)throw Error("Sessão de acompanhamento encerrada.");};
      const guardedApi=async(...args)=>{guard();const value=await api(...args);guard();return value;};
      try{
        const result=await waitJob(guardedApi,body,message=>{guard();status(message);},signal,{...options,submitPath,resumeId:entry.id,idempotencyKey:entry.key,lookup:entry.lookup});
        if(epoch===generation)pending.delete(fingerprint);
        return result;
      }catch(error){
        if(epoch===generation){
          if(error.recoverable){entry.id=error.jobId;entry.lookup=!entry.id;}
          // When disconnected, do not accidentally submit a new task on re-entry.
          else if(error.jobWait){pending.delete(fingerprint);}
          else if(signal?.aborted){entry.lookup=!entry.id;}
          else pending.delete(fingerprint);
        }
        throw error;
      }finally{entry.running=false;}
    }
  };
}
