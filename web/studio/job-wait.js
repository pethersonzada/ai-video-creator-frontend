// Only an explicit user cancellation may request remote cancellation.
// Navigation, session changes and connection loss detach the local observer.
const userCancellation=new Error('Cancelamento solicitado pelo usuário.');
export function cancelJob(controller){controller?.abort(userCancellation);}
const sleep=(ms,signal)=>new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(signal.reason);return;}
  const abort=()=>{clearTimeout(timer);reject(signal.reason);};
  const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},ms);
  signal?.addEventListener('abort',abort,{once:true});
});
const terminal=new Set(['succeeded','failed','cancelled','interrupted']);
const transient=e=>e instanceof TypeError||e?.name==='TimeoutError'||[429,502,503,504].includes(e?.status);
export async function waitJob(api,body,status,signal,submitPath='/api/jobs',timing={}){
  const delay=timing.sleep??sleep,now=timing.now??Date.now,limit=timing.limit??12*60*1000;
  let job;
  const detach=()=>new Error('Acompanhamento interrompido. A tarefa '+job.id.slice(0,8)+' pode continuar no servidor. Consulte Meus projetos → Minhas tarefas.');
  try{
    // A POST with uncertain outcome must not be submitted again automatically.
    signal?.throwIfAborted();
    job=await api(submitPath,body);
    if(typeof job?.id!=='string'||!job.id)throw Error('Servidor não retornou a identificação da tarefa.');
    const path='/api/jobs/'+encodeURIComponent(job.id);
    const deadline=now()+limit;
    let failures=0;
    while(now()<deadline){
      signal?.throwIfAborted();
      status('Tarefa '+job.id.slice(0,8)+' · '+({queued:'na fila',running:'em execução',cancel_requested:'cancelamento solicitado'}[job.status]??job.status));
      if(job.status==='succeeded')return job;
      if(terminal.has(job.status))throw Error('Tarefa '+job.status+(job.errorCode?' · '+job.errorCode:''));
      await delay(2000*Math.max(1,2**failures),signal);
      signal?.throwIfAborted();
      try{
        const next=await api(path);
        if(next?.id!==job.id)throw Error('Identificação da tarefa divergente.');
        job=next;failures=0;
      }catch(error){
        signal?.throwIfAborted();
        if(!transient(error)||++failures>2)throw detach();
        status('Conexão instável. A tarefa continua registrada; tentando recuperar o acompanhamento.');
      }
    }
    throw detach();
  }catch(error){
    if(job?.id&&!terminal.has(job.status)&&signal?.aborted){
      if(signal.reason===userCancellation){
        try{await api('/api/jobs/'+encodeURIComponent(job.id)+'/cancel',{});}
        catch{throw new Error('Cancelamento não confirmado. Consulte Minhas tarefas.');}
        throw userCancellation;
      }
      throw detach();
    }
    if(!job?.id&&transient(error))throw Error('Não foi possível confirmar o envio. Consulte Minhas tarefas antes de solicitar novamente.');
    throw error;
  }
}
