import {assisted} from './assisted.js';
import {validateBoard} from './story.js';

export function compileAI(result){
  if(!result?.board||!Array.isArray(result.board.beats))throw Error('Resultado de IA inválido.');
  const {title,beats}=result.board;
  const vocabulary=new Set(['ring','answer','listen','door','walk','run','react','meet','greet','endcall']);
  if(beats.length<6||beats.length>14||beats.some(b=>!vocabulary.has(b.action)||typeof b.narration!=='string'||/[\r\n[\]]/.test(b.narration)||b.narration.length>175))throw Error('Ações ou falas inválidas.');
  const board=assisted(title,beats.map(b=>'['+b.action+'] '+b.narration).join('\n'),{duration:result.duration,world:'city'}).board;
  let i=0;
  for(const scene of board.scenes)for(const beat of scene.blocking){
    const cue=beats[i++];
    if(['focus','worry','fear','surprise','relief'].includes(cue.mood))for(const actor of beat.cast)actor.mood=cue.mood;
    const lensOffset={wide:6,medium:0,close:-5,track:0}[cue.camera];
    if(Number.isFinite(lensOffset))beat.camera.lens=Math.max(28,Math.min(52,beat.camera.lens+lensOffset));
  }
  return validateBoard(board);
}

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
export async function waitJob(api,body,status,signal,{resumeId,pollMs=2000,maxWaitMs=12*60*1000,maxPollFailures=4}={}){
  let job,id=resumeId;
  const route=()=>'/api/jobs/'+encodeURIComponent(id);
  const deadline=Date.now()+maxWaitMs;
  try{
    signal?.throwIfAborted();
    if(!id){
      // A POST whose response is lost may have succeeded. Never retry it automatically.
      try{job=await api('/api/jobs',body);}
      catch(error){
        if(error?.httpStatus>=400&&error.httpStatus<500&&!transient(error))throw error;
        throw issue('Não foi possível confirmar a criação. Consulte o histórico de tarefas antes de enviar novamente.');
      }
      if(!validJob(job))throw issue('Resposta de criação inválida. Consulte o histórico antes de enviar novamente.');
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
    if(signal?.aborted&&id&&!terminal.has(job?.status)){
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
function el(tag,text,parent){
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(parent)parent.append(node);
  return node;
}
export function mountProviderPanel(parent,api,onDisconnect){
  const panel=el('details',undefined,parent);el('summary','Provedores de IA (privado)',panel);
  el('p','Orçamento monetário: US$ 0. Cadastre apenas chaves de contas gratuitas dedicadas, sem cobrança. Os modelos são restritos à lista revisada. O ChatGPT aguarda autorização.',panel);
  const message=el('p','Entre na sua conta para consultar.',panel);message.setAttribute('role','status');
  const area=el('div',undefined,panel);
  const benchmarks=el('div',undefined,panel);
  const refresh=el('button','Consultar provedores',panel);refresh.type='button';
  const theme=el('select',undefined,benchmarks);
  theme.setAttribute('aria-label','Tema para comparar modelos');
  for(const [i,t] of ['Ligação do futuro','Mensagem atrás da porta','Reencontro inesperado'].entries())theme.add(new Option(t,i));
  const compare=el('button','Comparar modelos no mesmo tema',benchmarks);compare.type='button';
  const cancel=el('button','Cancelar teste',benchmarks);cancel.type='button';cancel.disabled=true;
  const results=el('div',undefined,benchmarks);
  let controller;
  const run=async action=>{try{await action()}catch(e){message.textContent=e.message}};
  async function load(){
    const data=await api('/api/ai/providers');
    area.replaceChildren();
    for(const p of data.providers){
      const box=el('fieldset',undefined,area);el('legend',p.id,box);
      if(p.id==='chatgpt'){el('p','Indisponível: autorização oficial pendente.',box);continue}
      const key=el('input',undefined,box);key.type='password';key.spellcheck=false;key.autocapitalize='none';key.autocomplete='off';key.setAttribute('aria-label','Chave de API de '+p.id);key.placeholder=p.configured?'Chave configurada (em branco preserva)':'API key';
      const models=[];
      for(const m of p.allowed_models){
        const label=el('label',undefined,box),input=el('input',undefined,label);input.type='checkbox';input.style.width='auto';input.checked=(p.models||[]).includes(m);label.append(document.createTextNode(' '+m));models.push([m,input]);
      }
      function check(label,checked){
        const l=el('label',undefined,box),i=el('input',undefined,l);i.type='checkbox';i.style.width='auto';i.checked=!!checked;l.append(document.createTextNode(' '+label));return i;
      }
      const enabled=check('Ativar provedor',p.enabled);
      const free=check(p.id==='cerebras'?'Autorizo uso de créditos de teste existentes, sem saldo pago, cartão ou cobrança':'Confirmo conta exclusivamente gratuita, sem cobrança nem upgrade',p.free_attested);
      let expiry;
      if(p.id==='cerebras'){const label=el('label','Validade do crédito de teste (UTC)',box);expiry=el('input',undefined,label);expiry.type='datetime-local';if(p.trial_until)expiry.value=new Date(p.trial_until).toISOString().slice(0,16)}
      function limit(label,v,max){const field=el('label',label,box);const i=el('input',undefined,field);i.type='number';i.min=1;i.max=max;i.value=v;return i}
      const rpm=limit('Limite local por minuto',p.rpm||5,20),rpd=limit('Limite local por 24 horas',p.rpd||20,50);
      el('p','Chamadas 24h: '+(p.calls24h??0)+' · tokens entrada/saída: '+(p.input24h??0)+'/'+(p.output24h??0)+(p.blocked_until?' · bloqueio até '+p.blocked_until:''),box);
      for(const r of data.ratings.filter(r=>r.provider===p.id))el('p',r.model+' · avaliação humana '+r.score.toFixed(1)+'/5 ('+r.samples+' amostras)',box);
      const save=el('button','Salvar configuração',box);save.type='button';
      save.onclick=()=>run(async()=>{
        const k=key.value;key.value='';
        await api('/api/ai/providers/'+p.id,{key:k,models:models.filter(x=>x[1].checked).map(x=>x[0]),enabled:enabled.checked,free_attested:free.checked,rpm:Number(rpm.value),rpd:Number(rpd.value),trial_until:expiry?.value?expiry.value+':00Z':null});
        message.textContent='Configuração salva. A chave não é retornada pelo servidor. Deixe em branco para preservar a existente.';await load();
      });
      const test=el('button','Testar modelo selecionado',box);test.type='button';
      test.onclick=()=>run(async()=>{
        const m=models.find(x=>x[1].checked)?.[0];if(!m)throw Error('Selecione um modelo e salve primeiro.');
        await execute({provider:'multi',mode:'test',target:p.id,model:m,benchmark:Number(theme.value),duration:75});
      });
      const remove=el('button','Remover credencial',box);remove.type='button';
      remove.onclick=()=>run(async()=>{if(!window.confirm('Remover a credencial de '+p.id+'?'))return;key.value='';await api('/api/ai/providers/'+p.id+'/remove',{});await load();});
    }
    message.textContent='Configurações privadas carregadas. Limites locais não representam a cota oficial.';
  }
  async function execute(body){
    if(controller)throw Error('Já existe um teste em andamento.');
    controller=new AbortController();cancel.disabled=false;results.replaceChildren();
    try{
      const job=await waitJob(api,body,s=>message.textContent=s,controller.signal);
      for(const row of job.result.results){
        const article=el('div',undefined,results);
        el('h3',row.provider+' / '+row.model,article);
        el('p',row.valid?'JSON validado':'Falha: '+row.error,article);
        if(!row.valid)continue;
        el('p',row.board.title,article);
        el('p',row.board.beats.map(b=>b.narration).join(' '),article);
        if(body.mode==='benchmark'){
          const rating={};
          for(const [k,label] of [['narrative','Narrativa'],['coherence','Coerência'],['creativity','Criatividade']]){
            el('label',label+' (1–5)',article);const s=el('select',undefined,article);s.add(new Option('Avaliar',''));for(let i=1;i<=5;i++)s.add(new Option(i,i));rating[k]=s;
          }
          const submit=el('button','Registrar avaliação',article);submit.type='button';
          submit.onclick=()=>run(async()=>{
            if(Object.values(rating).some(s=>!s.value))throw Error('Avalie os três critérios.');
            await api('/api/ai/benchmarks/'+job.id+'/rating',{provider:row.provider,model:row.model,...Object.fromEntries(Object.entries(rating).map(([k,s])=>[k,Number(s.value)]))});
            message.textContent='Avaliação registrada.';
          });
        }
      }
      message.textContent='Teste concluído. Validade é automática; qualidade narrativa requer avaliação humana.';
    }finally{controller=undefined;cancel.disabled=true;}
  }
  refresh.onclick=()=>run(load);
  compare.onclick=()=>run(()=>execute({provider:'multi',mode:'benchmark',benchmark:Number(theme.value),duration:75}));
  cancel.onclick=()=>controller?.abort();
  onDisconnect?.(()=>{controller?.abort();area.replaceChildren();results.replaceChildren();message.textContent='Sessão encerrada.'});
  return panel;
}

