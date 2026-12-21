import {CATEGORIES,factual,makeManifest,editEpisode,reorder,sourceBoard} from './production-model.js';
import {createJobTracker,cancelJobFromUser} from './job-recovery.js';
import {lookupEvidence} from './production-research.js';
import {makeSeriesZip,MAX_SESSION_MEDIA} from './production-zip.js';
import {openMediaLibrary} from './production-media.js';
const el=(tag,text,parent)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(parent)parent.append(n);return n;};
function select(parent,label,choices,value){const wrapper=el('label',label,parent),s=el('select',undefined,wrapper);s.setAttribute('aria-label',label);s.replaceChildren(...choices.map(([v,t])=>new Option(t,v)));s.value=value;return s;}
function area(parent,label,max,rows=3){const l=el('label',label,parent),t=el('textarea',undefined,l);t.setAttribute('aria-label',label);t.maxLength=max;t.rows=rows;return t;}
function button(parent,label,fn){const b=el('button',label,parent);b.type='button';b.onclick=fn;return b;}
export function mountProduction({api,isSignedIn,isBusy,loadBoard,readBoard,navigate,validateBoard,exportMovie,downloadFile}){
  const host=document.querySelector('.home-copy'),panel=el('details');
  document.querySelector('.home-intro').after(panel);
  const shortcut=button(host,'Produção por IA e séries',()=>{panel.open=true;panel.scrollIntoView({block:'start'});category.focus({preventScroll:true});});shortcut.className='production-shortcut';
  panel.className='production-panel';el('summary','Produção por IA e séries',panel);
  const body=el('div',undefined,panel);body.className='production-body';
  el('p','Crie uma ideia inédita, importe um roteiro completo ou planeje uma série. As tarefas usam seus provedores BYOK autorizados.',body).className='hint';
  const category=select(body,'Categoria',CATEGORIES,'suspense');
  const ideaBox=el('details',undefined,body);ideaBox.hidden=true;const ideaHeading=el('summary','Detalhes da ideia',ideaBox);
  const title=area(ideaBox,'Título',90,1),theme=area(ideaBox,'Tema',90,2),hook=area(ideaBox,'Gancho',250,2),synopsis=area(ideaBox,'Sinopse',1000,4),
    characters=area(ideaBox,'Personagens',1600,2),structure=area(ideaBox,'Estrutura narrativa',3200,3),art=area(ideaBox,'Direção artística',500,2),ending=area(ideaBox,'Desfecho',500,2),claims=area(ideaBox,'Afirmações a verificar (sem checagem externa)',4800,3);
  const controls=el('div',undefined,body);controls.className='production-options';
  const parts=select(controls,'Partes',[1,2,3,4].map(n=>[String(n),String(n)]),'1');
  const target=select(controls,'Provedor de produção',[['auto','Automático']],'auto');
  const providerEvidence=el('p','',body);providerEvidence.className='hint';
  const duration=select(controls,'Duração alvo por parte',[30,45,60,75,90].map(n=>[String(n),n+' s']),'60');
  const genre=select(controls,'Gênero do motor',[['suspense','Suspense'],['adventure','Aventura'],['drama','Drama']],'suspense');
  const world=select(controls,'Ambiente',[['auto','Automático'],['city','Cidade'],['forest','Floresta'],['ocean','Oceano'],['space','Espaço'],['lab','Laboratório'],['desert','Deserto']],'auto');
  const narrator=select(controls,'Narrador',[['pm_santa','Santa'],['pf_dora','Dora'],['pm_alex','Alex']],'pm_santa');
  const fullScript=area(body,'Roteiro próprio completo (opcional; narração sem marcadores)',12000,6);
  el('p','Formato: 9:16, 30 FPS, 720p ou 1080p, áudio e SRT. A exportação deste estúdio acontece no dispositivo; mantenha-o aberto.',body).className='hint';
  const renderStatus=el('p','Renderização remota: não verificada.',body);renderStatus.className='hint';
  const jobs=createJobTracker();
  const feedback=el('p','Entre na conta para usar a produção por IA.',body);feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
  let current=null,selected=0,controller=null,epoch=0,activeIdea=null,loaded=null,available=false,accountInfo=null;
  const status=s=>{feedback.textContent=s;};
  const actions=el('div',undefined,body);actions.className='production-actions';
  const retry=button(body,'Verificar conexão de produção',()=>connect(accountInfo));
  const cancel=button(actions,'Cancelar tarefa',()=>cancelJobFromUser(controller));cancel.hidden=true;
  const savedIdeas=select(body,'Ideias salvas',[['','Selecione uma ideia']],'');let ideaRows=[];
  const saved=select(body,'Séries salvas',[['','Selecione uma série']],'');
  const seriesBox=el('div',undefined,body);seriesBox.hidden=true;
  const episode=select(seriesBox,'Episódio',[],'');
  const canon=el('div',undefined,seriesBox);
  const voicesBox=el('details',undefined,seriesBox);el('summary','Elenco e vozes canônicas',voicesBox);const voiceFields=el('div',undefined,voicesBox);
  const sceneChoice=select(seriesBox,'Cena para regenerar',[['','Gere um storyboard']],'');
  const script=area(seriesBox,'Narração do episódio',3500,6);
  const summary=el('p',undefined,seriesBox);
  const evidenceBox=el('section',undefined,seriesBox);el('h3','Revisão factual e fontes',evidenceBox);
  const query=area(evidenceBox,'Título exato de artigo da Wikipédia',180,1),excerpt=el('p',undefined,evidenceBox),evidenceNote=area(evidenceBox,'Nota: quais afirmações esta fonte sustenta ou contradiz?',500,3),evidenceList=el('div',undefined,evidenceBox);let found=null;
  const reviewLabel=el('label',undefined,seriesBox),review=el('input',undefined,reviewLabel);review.type='checkbox';reviewLabel.append(' Revisei as afirmações factuais com fontes confiáveis (revisão manual).');
  const episodeActions=el('div',undefined,seriesBox);episodeActions.className='production-actions';
  const seriesStatus=el('p',undefined,seriesBox);seriesStatus.className='hint';
  const allButtons=[];
  const media=new Map();let disk=null;
  const key=(series,episode)=>series.id+':'+episode.id;
  const stamp=b=>JSON.stringify(sourceBoard(validateBoard(b)));
  const currentMedia=e=>{const item=media.get(key(current,e));return item&&e.board&&item.stamp===stamp(e.board)?item:null;};
  function sync(refresh=true){
    const e=current?.manifest?.episodes[selected];
    seriesBox.hidden=!e;
    if(e){
      episode.replaceChildren(...current.manifest.episodes.map((x,i)=>new Option((i+1)+'. '+x.plan.title+(x.approved?' · aprovado':x.board?' · storyboard pronto':''),String(i))));
      episode.value=String(selected);if(refresh)script.value=e.plan.script;script.disabled=e.approved||!!controller;
      summary.textContent=e.plan.arc+' · '+e.plan.ending+' · Continuidade: '+e.plan.continuity;
      canon.textContent=current.manifest.outline.cast.map(p=>p.name+' · '+p.voiceId+' · '+p.hairStyle).join(' / ');
      if(refresh){voiceFields.replaceChildren();for(const person of current.manifest.outline.cast){const field=select(voiceFields,person.name,[['pm_santa','Santa'],['pf_dora','Dora'],['pm_alex','Alex']],person.voiceId);field.dataset.actor=person.id;}sceneChoice.replaceChildren(...(e.board?.scenes??[]).map((scene,i)=>new Option((i+1)+'. '+scene.label,String(i))));}
      const canonLocked=current.manifest.episodes.some(x=>x.approved);
      for(const field of voiceFields.querySelectorAll('select'))field.disabled=!!controller||canonLocked;
      saveVoices.disabled=!!controller||canonLocked;
      sceneChoice.disabled=regenerateScene.disabled=!!controller||e.approved||!e.board;
      reviewLabel.hidden=evidenceBox.hidden=!factual(current.manifest.category);if(refresh){review.checked=!!e.reviewed;found=null;excerpt.textContent='';evidenceNote.value='';query.value='';}
      review.disabled=!!controller||e.approved;
      query.disabled=evidenceNote.disabled=!!controller||e.approved;
      evidenceList.replaceChildren(...(e.evidence??[]).map(source=>{const row=el('p');const link=el('a',source.title,row);link.href='https://pt.wikipedia.org/w/index.php?oldid='+source.revision;link.target='_blank';link.rel='noopener noreferrer';row.append(' · '+source.note);return row;}));
      findEvidence.disabled=attachEvidence.disabled=!!controller||e.approved;
      attachEvidence.disabled=attachEvidence.disabled||!found;
      const output=currentMedia(e);
      seriesStatus.textContent='Revisão '+current.revision+' · '+(e.approved?'Aprovado e bloqueado':e.board?'Storyboard disponível':'Roteiro sem storyboard')+(output?(output.durable?' · MP4 salvo neste dispositivo':' · MP4 nesta sessão')+(output.fallback?' · voz alternativa':''):'');
      exportEpisode.disabled=!!controller||!e.board;
      generatePending.disabled=!!controller||!current.manifest.episodes.some(x=>!x.approved&&!x.board);
      renderPending.disabled=!!controller||!current.manifest.episodes.some(x=>x.board&&!currentMedia(x));
      removeLocal.disabled=!!controller||!disk;
      downloadEpisode.disabled=!!controller||!output;
      downloadZip.disabled=!!controller||!current.manifest.episodes.every(x=>currentMedia(x));
      for(const b of episodeActions.querySelectorAll('[data-edit]'))b.disabled=!!controller||e.approved;
      regenerateScene.disabled=!!controller||e.approved||!e.board;
      open.disabled=!!controller||!e.board;
      prev.disabled=next.disabled=!!controller||current.manifest.episodes.some(x=>x.approved);
    }
    for(const b of allButtons)b.disabled=!!controller||!available;
    retry.disabled=!!controller||!isSignedIn();
    shortcut.disabled=!!controller;
    saved.disabled=savedIdeas.disabled=episode.disabled=!!controller||!available;
    for(const input of [category,parts,target,duration,genre,world,narrator,fullScript,title,theme,hook,synopsis,characters,structure,art,ending,claims])input.disabled=!!controller||!available;
    cancel.hidden=!controller;
  }
  function signed(){if(!isSignedIn())throw Error('Entre na conta e configure um provedor autorizado.');if(!available)throw Error('Servidor sem contrato de produção compatível. Verifique a conexão.');if(isBusy())throw Error('Finalize a operação do estúdio primeiro.');}
  async function task(fn){
    if(controller)return;
    const gen=epoch;
    try{signed();controller=new AbortController();sync(false);await fn(controller.signal,gen);}
    catch(e){if(gen===epoch)status(e.jobWait?e.message:controller?.signal.aborted?'Acompanhamento interrompido.':e.message);}
    finally{if(gen===epoch){controller=null;sync(false);}}
  }
  async function save(manifest,gen){
    if(gen!==epoch)throw Error('Sessão alterada.');
    const old=current;
    const data=await api('/api/production/series'+(old?'/'+encodeURIComponent(old.id):''),{revision:old?.revision??0,manifest});
    if(gen!==epoch)throw Error('Sessão alterada.');
    current=data;sync();
    return data;
  }
  async function list(gen){
    const rows=await api('/api/production/series');
    if(gen!==epoch)return;
    saved.replaceChildren(new Option('Selecione uma série',''),...rows.map(r=>new Option(r.title,r.id)));
    if(current)saved.value=current.id;
  }
  async function generate(req,signal){
    const result=await jobs.run(api,{...req,...(target.value!=='auto'?{target:target.value}:{})},status,signal,{submitPath:'/api/production/jobs'});
    if(result.result?.operation!==req.operation||!result.result.production)throw Error('Resposta de produção inválida.');
    providerEvidence.textContent=result.result.provider&&result.result.model?'Último resultado: '+result.result.provider+' / '+result.result.model+' · tarefa '+result.id:'';
    return result.result.production;
  }
  function add(parent,label,fn,edit=false){const b=button(parent,label,()=>task(fn));if(edit)b.dataset.edit='';else if(parent!==episodeActions&&parent!==evidenceBox&&parent!==voicesBox)allButtons.push(b);return b;}
  function fillIdea(idea){activeIdea=idea;ideaBox.hidden=false;ideaHeading.textContent='Editar ideia · '+idea.title;title.value=idea.title;theme.value=idea.theme;hook.value=idea.hook;synopsis.value=idea.synopsis;characters.value=idea.characters.join('\n');structure.value=idea.structure.join('\n');art.value=idea.art_direction;ending.value=idea.ending;claims.value=idea.claims.join('\n');}
  const lines=t=>t.value.split('\n').map(x=>x.trim()).filter(Boolean);
  async function listIdeas(gen){const rows=await api('/api/production/ideas');if(gen!==epoch)return;ideaRows=rows;savedIdeas.replaceChildren(new Option('Selecione uma ideia',''),...rows.map(r=>new Option(r.idea.title,r.id)));}
  savedIdeas.onchange=()=>{const item=ideaRows.find(x=>x.id===savedIdeas.value);if(item){category.value=item.category;fillIdea(item.idea);status('Ideia recuperada.');}};
  add(actions,'Salvar ideia',async(_signal,gen)=>{if(!activeIdea)throw Error('Gere uma ideia primeiro.');await api('/api/production/ideas',{category:category.value,idea:{title:title.value,theme:theme.value,hook:hook.value,synopsis:synopsis.value,characters:lines(characters),structure:lines(structure),art_direction:art.value,ending:ending.value,claims:lines(claims)}});await listIdeas(gen);status('Ideia salva.');});
  add(actions,'Atualizar ideias',async(_signal,gen)=>{await listIdeas(gen);status('Ideias atualizadas.');});
  const surprise=add(actions,'Surpreenda-me',async(signal,gen)=>{
    const idea=await generate({operation:'idea',category:category.value,history:activeIdea?[activeIdea.title]:[]},signal);
    if(gen!==epoch)return;
    fillIdea(idea);
    status(factual(category.value)?'Ideia gerada. Afirmações ainda não verificadas.':'Ideia inédita recebida do provedor.');
  });
  category.closest('label').after(actions);actions.prepend(surprise);
  add(actions,'Usar tema da ideia no estúdio',async()=>{
    if(!activeIdea)throw Error('Gere uma ideia primeiro.');
    const input=document.getElementById('idea');input.value=theme.value;input.dispatchEvent(new Event('input'));document.getElementById('home-method').value='multi';status('Tema transferido ao compositor.');
  });
  add(actions,'Planejar e salvar produção',async(signal,gen)=>{
    if(current)throw Error('Selecione Nova produção antes de criar outra.');
    const sourceScript=fullScript.value.trim();
    const topic=(activeIdea?theme.value:document.getElementById('idea').value).trim()||(sourceScript.length>=3?'Roteiro próprio':'');
    if(topic.length<3)throw Error('Informe o tema no compositor ou gere uma ideia.');
    const req={operation:'outline',category:category.value,theme:topic,script:sourceScript,parts:Number(parts.value),duration:Number(duration.value),narrator:narrator.value,genre:genre.value,world:world.value,
      brief:activeIdea?[title.value,hook.value,synopsis.value,characters.value,structure.value,art.value,ending.value,claims.value].join('\n').slice(0,8000):''};
    const outline=await generate(req,signal);
    if(gen!==epoch)return;
    selected=0;await save(makeManifest(outline,req.category,req.duration,crypto.getRandomValues(new Uint32Array(1))[0]),gen);await list(gen);status('Produção salva. Revise o roteiro e gere cada storyboard.');
  });
  add(actions,'Nova produção',async()=>{current=null;loaded=null;selected=0;saved.value='';activeIdea=null;ideaBox.hidden=true;fullScript.value='';sync();status('Nova produção. O projeto anterior continua salvo.');});
  add(actions,'Atualizar séries',async(_signal,gen)=>{await list(gen);status('Séries atualizadas.');});
  async function restoreMedia(gen){if(!disk||!current)return;const series=current;for(const e of series.manifest.episodes){if(!e.board)continue;try{const item=await disk.get(series.id,e.id,stamp(e.board));if(gen!==epoch||current!==series)return;if(item)media.set(key(series,e),item);}catch{}}}
  saved.onchange=()=>{if(saved.value)task(async(_signal,gen)=>{const data=await api('/api/production/series/'+encodeURIComponent(saved.value));if(gen===epoch){current=data;selected=0;loaded=null;await restoreMedia(gen);sync();status('Produção recuperada.');}});};
  episode.onchange=()=>{selected=Number(episode.value);sync();};
  add(episodeActions,'Salvar narração',async(_signal,gen)=>{await save(editEpisode(current.manifest,selected,{script:script.value}),gen);status('Narração salva; gere novamente o storyboard deste episódio.');},true);
  add(episodeActions,'Gerar storyboard deste episódio',async(signal,gen)=>{
    const index=selected,base=script.value.trim()===current.manifest.episodes[index].plan.script?current.manifest:editEpisode(current.manifest,index,{script:script.value});
    const outline=base.outline,board=await generate({operation:'episode',category:base.category,theme:outline.title,duration:base.duration,parts:base.episodes.length,narrator:outline.narratorVoice,world:outline.world,genre:outline.genre,outline,episode:index},signal);
    validateBoard(board);
    await save(editEpisode(base,index,{board}),gen);status('Storyboard salvo apenas neste episódio.');
  },true);
  const generatePending=add(episodeActions,'Gerar storyboards pendentes',async(signal,gen)=>{
    const total=current.manifest.episodes.length;
    for(let index=0;index<total;index++){
      if(signal.aborted||gen!==epoch)throw Error('Tarefa cancelada.');
      const base=current.manifest,e=base.episodes[index];
      if(e.approved||e.board)continue;
      const outline=base.outline;
      status('Gerando episódio '+(index+1)+' de '+total+'...');
      const board=await generate({operation:'episode',category:base.category,theme:outline.title,duration:base.duration,parts:total,narrator:outline.narratorVoice,world:outline.world,genre:outline.genre,outline,episode:index},signal);
      validateBoard(board);await save(editEpisode(base,index,{board}),gen);
    }
    status('Storyboards pendentes gerados e salvos. Episódios aprovados preservados.');
  });
  const open=add(episodeActions,'Abrir prévia e editar no estúdio',async()=>{
    const e=current.manifest.episodes[selected];if(!e.board)throw Error('Storyboard ainda não gerado.');
    loadBoard(e.board);loaded={id:current.id,episode:e.id,revision:current.revision};navigate();status('Storyboard carregado no estúdio.');
  });
  add(episodeActions,'Salvar edição do estúdio',async(_signal,gen)=>{
    const e=current.manifest.episodes[selected];if(!loaded||loaded.id!==current.id||loaded.episode!==e.id||loaded.revision!==current.revision)throw Error('Abra novamente este episódio antes de salvar a edição.');
    const next=sourceBoard(readBoard());validateBoard(next);
    await save(editEpisode(current.manifest,selected,{board:next}),gen);loaded.revision=current.revision;status('Edição salva no episódio.');
  },true);
  add(episodeActions,'Aprovar e bloquear episódio',async(_signal,gen)=>{
    const m=structuredClone(current.manifest);
    await save(editEpisode(m,selected,{approved:true,...(factual(m.category)?{reviewed:review.checked}:{})}),gen);status('Episódio aprovado e bloqueado.');
  },true);
  const prev=add(episodeActions,'Mover para cima',async(_signal,gen)=>{const old=selected;await save(reorder(current.manifest,old,-1),gen);selected=Math.max(0,old-1);sync();});
  const next=add(episodeActions,'Mover para baixo',async(_signal,gen)=>{const old=selected;await save(reorder(current.manifest,old,1),gen);selected=Math.min(current.manifest.episodes.length-1,old+1);sync();});
  const saveVoices=add(voicesBox,'Salvar vozes do elenco',async(_signal,gen)=>{
    if(current.manifest.episodes.some(e=>e.approved))throw Error('Elenco bloqueado após aprovação.');
    const manifest=structuredClone(current.manifest);let changed=false;
    for(const input of voiceFields.querySelectorAll('select')){const actor=manifest.outline.cast.find(p=>p.id===input.dataset.actor);if(actor.voiceId!==input.value){actor.voiceId=input.value;changed=true;}}
    if(!changed){status('Nenhuma voz alterada.');return;}
    for(const e of manifest.episodes){delete e.board;e.reviewed=false;}
    await save(manifest,gen);status('Vozes salvas. Gere novamente os storyboards para garantir continuidade.');
  });
  const regenerateScene=add(episodeActions,'Regenerar somente a cena selecionada',async(signal,gen)=>{
    const index=selected,base=current.manifest,e=base.episodes[index];if(!e.board)throw Error('Gere o storyboard primeiro.');
    const scene=Number(sceneChoice.value),outline=base.outline;
    const board=await generate({operation:'scene',category:base.category,theme:outline.title,duration:base.duration,parts:base.episodes.length,narrator:outline.narratorVoice,world:outline.world,genre:outline.genre,outline,episode:index,board:e.board,scene},signal);
    validateBoard(board);await save(editEpisode(base,index,{board}),gen);status('Cena regenerada; demais cenas preservadas.');
  },true);
  const findEvidence=add(evidenceBox,'Consultar fonte pública',async(signal)=>{found=await lookupEvidence(query.value,signal);excerpt.textContent=found.title+' · '+found.excerpt;status('Fonte localizada. Compare com o roteiro; a consulta não prova automaticamente a afirmação.');});
  const attachEvidence=add(evidenceBox,'Anexar fonte e nota',async(_signal,gen)=>{if(!found||evidenceNote.value.trim().length<3)throw Error('Consulte uma fonte e escreva a nota de revisão.');const old=current.manifest.episodes[selected].evidence??[];if(old.length>=6)throw Error('Limite de seis fontes por episódio.');const {excerpt:ignored,...ref}=found;await save(editEpisode(current.manifest,selected,{evidence:[...old,{...ref,note:evidenceNote.value.trim()}]}),gen);status('Referência salva; revisão manual ainda necessária.');});
  const exportEpisode=add(episodeActions,'Renderizar este episódio',async()=>{
    const e=current.manifest.episodes[selected];if(!e.board)throw Error('Gere o storyboard primeiro.');
    loadBoard(e.board);loaded={id:current.id,episode:e.id,revision:current.revision};navigate();
    // The Studio owns cancellation and progress during the export; no second renderer.
    await exportMovie();
  });
  const renderPending=add(episodeActions,'Renderizar episódios pendentes',async(signal,gen)=>{
    for(const [index,e] of current.manifest.episodes.entries()){
      if(signal.aborted||gen!==epoch)throw Error('Tarefa cancelada.');
      if(!e.board||currentMedia(e))continue;
      selected=index;loadBoard(e.board);loaded={id:current.id,episode:e.id,revision:current.revision};navigate();
      await exportMovie();if(!current||!currentMedia(e))throw Error('Renderização interrompida. Episódios concluídos preservados.');
    }
    status('Episódios pendentes com storyboard renderizados.');
  });
  const removeLocal=add(episodeActions,'Apagar mídia local desta série',async()=>{if(!disk)throw Error('Armazenamento local indisponível.');if(!confirm('Apagar apenas os vídeos locais desta série? O manifesto permanece salvo.'))return;await disk.removeSeries(current.id);for(const e of current.manifest.episodes)media.delete(key(current,e));sync(false);status('Mídia local removida.');});
  const downloadEpisode=add(episodeActions,'Baixar MP4 deste episódio',async()=>{
    const e=current.manifest.episodes[selected],item=currentMedia(e);if(!item)throw Error('Renderize este episódio primeiro.');
    downloadFile(item.movie,e.id+'.mp4');
  });
  const downloadZip=add(episodeActions,'Baixar série completa em ZIP',async(signal)=>{
    const files=[];
    for(const e of current.manifest.episodes){const item=currentMedia(e);if(!item)throw Error('Renderize todos os episódios primeiro.');files.push({name:e.id+'.mp4',blob:item.movie});if(item.srt)files.push({name:e.id+'.srt',blob:new Blob([item.srt],{type:'text/plain;charset=utf-8'})});}
    files.push({name:'manifest.json',blob:new Blob([JSON.stringify(current.manifest,null,2)],{type:'application/json'})});
    status('Montando ZIP sem recomprimir os vídeos.');const archive=disk?await disk.zip(current.id,files,makeSeriesZip,signal):await makeSeriesZip(files,signal);downloadFile(archive,'serie.zip');status('ZIP pronto para baixar.');
  });
  async function recordMovie({board,movie,srt,voices}){
    if(!current||!loaded||loaded.id!==current.id)return;
    const e=current.manifest.episodes.find(x=>x.id===loaded.episode);if(!e?.board||stamp(board)!==stamp(e.board))return;
    const gen=epoch,series=current,id=key(series,e);media.delete(id);
    const record={movie,srt,stamp:stamp(board),fallback:voices.some(v=>!['pf_dora','pm_alex','pm_santa'].includes(v))};
    if(disk){try{const item=await disk.save(series.id,e.id,record);if(gen!==epoch)return;media.set(id,item);sync(false);status('MP4 persistido neste dispositivo.');return;}catch(error){if(gen!==epoch)return;status('Disco local indisponível: '+error.message+'; usando coleção de sessão.');}}
    let used=[...media.values()].reduce((n,v)=>n+v.movie.size,0);
    if(used+movie.size>MAX_SESSION_MEDIA){status('MP4 disponível no estúdio; limite de 192 MiB da coleção local excedido.');return;}
    media.set(id,record);
    sync(false);status('MP4 do episódio disponível nesta sessão.');
  }
  function reset(){jobs.clear();renderStatus.textContent='Renderização remota: não verificada.';available=false;accountInfo=null;media.clear();disk=null;providerEvidence.textContent='';target.replaceChildren(new Option('Automático','auto'));epoch++;controller?.abort();controller=null;current=activeIdea=loaded=null;selected=0;ideaBox.hidden=true;for(const t of [title,theme,hook,synopsis,characters,structure,art,ending,claims,fullScript,script])t.value='';saved.replaceChildren(new Option('Selecione uma série',''));savedIdeas.replaceChildren(new Option('Selecione uma ideia',''));ideaRows=[];found=null;status('Entre na conta para usar a produção por IA.');sync();}
  async function connect(info){
    if(!isSignedIn()||!info)return;
    accountInfo=info;const gen=epoch;available=false;renderStatus.textContent='Renderização remota: verificando…';sync(false);retry.disabled=true;status('Verificando compatibilidade do backend de produção…');
    try{
      const caps=await api('/api/production/capabilities');if(gen!==epoch)return;
      if(caps.contract!=='cinema-production-v1'||caps.budgetUsd!==0)throw Error('Contrato incompatível');
      const limit=Number(caps.maxParts);if(!Number.isInteger(limit)||limit<1||limit>8)throw Error('Limite inválido');
      parts.replaceChildren(...Array.from({length:limit},(_,i)=>new Option(String(i+1),String(i+1))));
      if(Array.isArray(caps.targets))target.replaceChildren(...[['auto','Automático'],['groq','Groq · teste explícito'],['openrouter','OpenRouter · teste explícito']].filter(([id])=>caps.targets.includes(id)).map(([id,t])=>new Option(t,id)));
      renderStatus.textContent=caps.taskRecovery?.render===true?'Servidor anuncia render remoto disponível. Este estúdio ainda exporta localmente.':caps.taskRecovery?.render===false?'Renderização remota indisponível. A exportação depende do dispositivo.':'Renderização remota não confirmada.';
      available=true;status('Produção conectada. Use os provedores configurados.');
      try{const lib=await openMediaLibrary(info.accountId);if(gen===epoch)disk=lib;}catch{}
    }catch{if(gen===epoch){renderStatus.textContent='Renderização remota: não verificada.';status('Backend de produção indisponível ou desatualizado. Projetos e recursos legados continuam acessíveis. Aguarde a atualização autorizada.');}}
    finally{if(gen===epoch)sync(false);}
  }
  sync(false);
  return {reset,recordMovie,connected:connect,isBusy:()=>Boolean(controller)};
}
