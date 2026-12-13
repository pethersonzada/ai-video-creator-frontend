import {assisted} from './assisted.js';
import {validateBoard, worldFor, WORLDS} from './story.js';

export function compileAI(result, options={}){
  if(result?.board?.version===2)return validateBoard(result.board);
  if(!result?.board||!Array.isArray(result.board.beats))throw Error('Resultado de IA inválido.');
  const {title,beats}=result.board;
  const vocabulary=new Set(['ring','answer','listen','door','walk','run','react','meet','greet','endcall']);
  if(beats.length<6||beats.length>14||beats.some(b=>!vocabulary.has(b.action)||typeof b.narration!=='string'||/[\r\n[\]]/.test(b.narration)||b.narration.length>175))throw Error('Ações ou falas inválidas.');
  const board=assisted(title,beats.map(b=>'['+b.action+'] '+b.narration).join('\n'),{duration:result.duration,world:WORLDS.includes(options.world)?options.world:worldFor(options.theme??title),cinema:true}).board;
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
export async function waitJob(api,body,status,signal,submitPath='/api/jobs'){
  let job;
  try{
    // Do not abort submission: retain the ID so a cancellation can be persisted.
    job=await api(submitPath,body);
    const deadline=Date.now()+12*60*1000;
    while(Date.now()<deadline){
      signal?.throwIfAborted();
      status('Tarefa '+job.id.slice(0,8)+' · '+({queued:'na fila',running:'em execução',cancel_requested:'cancelamento solicitado'}[job.status]??job.status));
      if(job.status==='succeeded')return job;
      if(['failed','cancelled','interrupted'].includes(job.status))throw Error('Tarefa '+job.status+(job.errorCode?' · '+job.errorCode:''));
      await sleep(2000,signal);
      job=await api('/api/jobs/'+job.id);
    }
    throw Error('Limite local de espera atingido.');
  }catch(error){
    if(job?.id&&!['succeeded','failed','cancelled','interrupted'].includes(job.status))await api('/api/jobs/'+job.id+'/cancel',{}).catch(()=>{});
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

