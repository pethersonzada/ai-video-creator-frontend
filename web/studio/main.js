import './style.css';
import {compileAI,waitJob,mountProviderPanel} from './multi.js';
import {createAccountClient} from './account.js';
let aiRequest;
import {subtitles} from './subtitles.js';
import { assisted, phonePilot, PHONE_TITLE, PHONE_SCRIPT } from './assisted.js';
import { request as localRequest, connect as localConnect, generate as codexGenerate } from './codex.js';
import deepSignal from './deep-signal.json';
import { fiction, research, sourceURL, validateBoard } from './story.js';
import { createComposite } from './composite.js';

const get = id => document.getElementById(id);
const form = get('form');
const theme = get('theme');
const kind = get('kind');
const editor = get('board');
const player = get('video');
const download = get('download');
const preview = get('preview');
const sceneSelect = get('scene');
const progress = get('progress');
const cancel = get('cancel');

let board, composite, imported = false, active, movieURL, subtitleURL;

function status(message, amount) {
  get('status').textContent = message;
  progress.hidden = amount === undefined;
  if (amount !== undefined) progress.value = amount;
}

function clearMovie() {
  if(subtitleURL){URL.revokeObjectURL(subtitleURL);subtitleURL=undefined;get('subtitles').hidden=true;get('subtitles').removeAttribute('href');}
  if (!movieURL) return;
  player.pause();
  player.removeAttribute('src');
  player.load();
  URL.revokeObjectURL(movieURL);
  movieURL = undefined;
  player.hidden = download.hidden = true;
  download.removeAttribute('href');
  preview.hidden = false;
  get('scene-control').hidden = false;
}

function drawScene() {
  if (!composite) return;
  const index = Number(sceneSelect.value);
  const scene = board.scenes[index];
  const cue=Number(get('cue').value)||0;
  const phase=Number(get('phase').value)/100;
  composite.draw(scene.action, .8 + index * 3 + phase*3, phase, scene.lines[cue], index===0,phase,scene.blocking?.[cue],phase);
}

function updateCues(){
  const scene=board.scenes[Number(sceneSelect.value)];
  get('cue').replaceChildren(...scene.lines.map((line,i)=>new Option((i+1)+'. '+line.slice(0,70),i)));
  drawScene();
}
function setBoard(next) {
  clearMovie();
  board = next;
  editor.value = JSON.stringify(board, null, 2);
  sceneSelect.replaceChildren(...board.scenes.map((scene, index) => new Option(scene.label, index)));
  const source = get('source');
  source.replaceChildren();
  const url = sourceURL(board);
  if (url) {
    const link = document.createElement('a');
    link.href = url;
    link.textContent = `Fonte: ${board.source.title} · Wikipédia`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    source.append(link);
  }
  composite?.dispose();
  composite = undefined;
  composite = createComposite(preview, board, 360, 640);
  updateCues();
  get('publish-title').value=board.title;
  get('publish-description').value=board.scenes[0].lines.join(' ');
  get('publish-tags').value=board.kind==='fiction'?'#ficcao #animacao #historia':'#educacao #animacao';
}

function setBusy(busy) {
  for (const id of ['theme', 'kind', 'multi-mode', 'duration', 'voice', 'world-style', 'script', 'phone-pilot', 'cue', 'phase', 'size', 'make', 'plan', 'use', 'board', 'board-file', 'scene', 'cinematic', 'chatgpt-login', 'chatgpt-models', 'codex-model', 'plan-only']) get(id).disabled = busy;
  get('clear').disabled = busy || !imported;
  cancel.hidden = !busy;
}

async function fromTopic(signal) {
  if(kind.value==='multi'){
    if(!aiRequest)throw Error('Backend privado indisponível.');
    const job=await waitJob(aiRequest,{provider:'multi',mode:get('multi-mode').value,theme:theme.value,duration:Number(get('duration').value)||75},status,signal);
    return compileAI(job.result);
  }
  if(kind.value==='assisted'){
    const result=assisted(theme.value,get('script').value,{duration:Number(get('duration').value)||undefined});
    status(result.known+' de '+result.total+' falas com ação reconhecida; demais usam reação.');
    return result.board;
  }
  if (kind.value === 'codex') {
    if (!get('plan-only').checked) throw Error('Confirme a desativação dos créditos adicionais nas configurações de uso do ChatGPT.');
    const model = get('codex-model').value;
    if (!model) throw Error('Conecte o ChatGPT e selecione um modelo.');
    return validateBoard(await codexGenerate(theme.value, model, status, signal));
  }
  const next=kind.value==='facts'?await research(theme.value,signal):fiction(theme.value,get('world-style').value);
  const duration=Number(get('duration').value);
  return duration?validateBoard({...next,duration}):next;
}

async function run(exportMovie) {
  if (active || (!imported && !form.reportValidity())) return;
  const controller = new AbortController();
  active = controller;
  setBusy(true);
  try {
    status('Montando storyboard');
    if (!imported) {
      const next = await fromTopic(controller.signal);
      controller.signal.throwIfAborted();
      setBoard(next);
      imported=true; // retries and export use the same validated board
      get('clear').disabled=false;
    }
    controller.signal.throwIfAborted();
    if (!exportMovie) {
      status(`Prévia pronta · ${board.scenes.length} cenas`);
      return;
    }
    const { renderMovie } = await import('./export.js');
    // Release preview WebGL context before allocating the export context.
    composite?.dispose();composite=undefined;
    let srt;
    const movie = await renderMovie(board, Number(get('size').value), status, controller.signal,{voiceId:get('voice').value,onTimeline:timeline=>{srt=subtitles(timeline);}});
    controller.signal.throwIfAborted();
    clearMovie();
    movieURL = URL.createObjectURL(movie);
    if(srt){subtitleURL=URL.createObjectURL(new Blob([srt],{type:'text/plain;charset=utf-8'}));get('subtitles').href=subtitleURL;get('subtitles').hidden=false;}
    player.src = movieURL;
    download.href = movieURL;
    download.download = `${board.title.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'video'}.mp4`;
    player.hidden = download.hidden = false;
    preview.hidden = get('scene-control').hidden = true;
    status('MP4 pronto para baixar.');
  } catch (error) {
    status(controller.signal.aborted ? 'Geração cancelada.' : error.message);
  } finally {
    active = undefined;
    setBusy(false);
    if(!composite&&board){try{composite=createComposite(preview,board,360,640,{economical:true});drawScene();}catch(error){console.warn('Preview recovery:',error.message);}}
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  run(true);
});
get('plan').addEventListener('click', () => { imported=false; run(false); });
get('phone-pilot').addEventListener('click',()=>{if(active)return;theme.value=PHONE_TITLE;get('script').value=PHONE_SCRIPT;kind.value='assisted';get('assisted-input').hidden=false;get('multi-controls').hidden=true;get('duration').value='75';setBoard(phonePilot());imported=true;get('clear').disabled=false;status('Piloto de 75 segundos pronto para exportar.');});
get('cinematic').addEventListener('click', () => {
  if (active) return;
  try {
    setBoard(validateBoard(deepSignal));
    imported = true;
    get('clear').disabled = false;
    status('A última luz do abismo · 65 segundos. Gerar MP4 usa este storyboard.');
  } catch (error) {
    status(error.message);
  }
});
function useStoryboard(value) {
  try {
    setBoard(validateBoard(JSON.parse(value)));
    imported = true;
    get('clear').disabled = false;
    status('Storyboard importado. Gerar MP4 usará essas cenas.');
  } catch (error) {
    status(error instanceof SyntaxError ? 'O storyboard não está em JSON válido.' : error.message);
  }
}
get('use').addEventListener('click', () => useStoryboard(editor.value));
get('board-file').addEventListener('change', async event => {
  const file = event.currentTarget.files[0];
  if (!file) return;
  if (file.size > 96_000) {
    status('Use um storyboard de até 96 kB.');
    return;
  }
  try {
    const contents = await file.text();
    if (!active) useStoryboard(contents);
  } catch {
    status('Falha ao ler o arquivo.');
  } finally {
    get('board-file').value = '';
  }
});
const resetImport = () => {
  imported = false;
  get('clear').disabled = true;
};
get('clear').addEventListener('click', () => {
  resetImport();
  run(false);
});
theme.addEventListener('input', resetImport);
get('script').addEventListener('input',resetImport);
get('duration').addEventListener('change',resetImport);
get('multi-mode').addEventListener('change',resetImport);
get('world-style').addEventListener('change',resetImport);
async function loadModels() {
  const result = await localRequest('/models');
  get('codex-model').replaceChildren(...Object.entries(result.models).map(([id, label]) => new Option(label, id)));
  status(Object.keys(result.models).length ? 'Selecione um modelo. O acesso será confirmado na geração.' : 'Nenhum modelo elegível listado.');
}
async function authAction(login) {
  if (active) return;
  setBusy(true);
  cancel.hidden = true;
  try {
    if (login) await localConnect(status);
    await loadModels();
  } catch (error) { status(error.message); }
  finally { setBusy(false); }
}
get('chatgpt-login').addEventListener('click', () => authAction(true));
get('chatgpt-models').addEventListener('click', () => authAction(false));
kind.addEventListener('change', () => {
  resetImport();
  get('codex-controls').hidden = true;
  get('multi-controls').hidden = kind.value!=='multi';
  get('assisted-input').hidden = kind.value!=='assisted';
  if(kind.value==='multi'){get('mode-hint').textContent='IA real no backend. Entre na sua conta e configure seus provedores antes de gerar.';return;}
  if(kind.value==='assisted'){get('mode-hint').textContent='Importação textual com ações reutilizáveis, sem IA externa.';return;}
  if (kind.value === 'codex') { get('mode-hint').textContent = 'O Codex dirige as cenas; o motor local renderiza o MP4.'; authAction(false); return; }
  get('mode-hint').textContent = kind.value === 'facts'
    ? 'Digite o título exato do artigo em português. O resumo vai para o storyboard editável.'
    : 'Uma história em cinco cenas com imagens geradas em 3D.';
});
sceneSelect.addEventListener('change', updateCues);
get('cue').addEventListener('change',drawScene);
get('phase').addEventListener('input',drawScene);
get('cover').onclick=()=>{if(!board)return;preview.toBlob(blob=>{if(blob)downloadFile(blob,'capa.png')},'image/png')};
function downloadFile(blob,name){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}
get('metadata').onclick=()=>downloadFile(new Blob([JSON.stringify({title:get('publish-title').value,description:get('publish-description').value,hashtags:get('publish-tags').value,reviewSynthetic:get('synthetic').checked,voice:'Piper '+get('voice').value,voiceAttribution:get('voice').value==='pt_BR-edresson-low'?'Edresson TTS-Portuguese-Corpus · CC BY 4.0 · https://github.com/Edresson/TTS-Portuguese-Corpus':'Piper Faber · dataset CC0 (model card)'},null,2)],{type:'application/json'}),'publicacao.json');
cancel.addEventListener('click', () => active?.abort());
try {
  get('script').value=PHONE_SCRIPT;
  setBoard(phonePilot());
  imported=true;
  get('clear').disabled=false;
} catch (error) {
  status(`Prévia 3D indisponível neste navegador. ${error.message}`);
}

const projectApi = import.meta.env.VITE_API_URL || location.origin;
try{
  const endpoint=new URL(projectApi,location.origin);
  const client=createAccountClient(endpoint);
  const library=document.createElement('section');
  library.innerHTML='<h2>Meus projetos</h2><p data-user>Entre na sua conta para salvar e abrir projetos.</p><button type="button" data-settings>Minha conta e provedores</button><button type="button" data-load>Carregar projetos</button><button type="button" data-tasks>Minhas tarefas</button><div data-task-list></div><button type="button" data-save>Salvar storyboard</button><label>Projeto salvo <select></select></label><button type="button" data-open>Abrir projeto</button><p role="status" data-message></p>';
  form.after(library);
  const settings=document.createElement('section');
  settings.className='account-settings';settings.hidden=true;
  settings.innerHTML='<button type="button" data-back>Voltar ao estúdio</button><h1>Minha conta</h1><p class="hint">Cada conta usa somente suas próprias credenciais e projetos. As chaves são enviadas ao backend HTTPS e nunca retornam ao navegador.</p><form data-login><label>Usuário <input name="username" autocomplete="username" minlength="3" maxlength="40" required></label><label>Senha <input name="password" type="password" autocomplete="current-password" minlength="12" maxlength="128" required></label><button type="submit">Entrar</button></form><details data-register><summary>Criar conta por convite</summary><form data-signup><label>Usuário <input name="username" autocomplete="username" minlength="3" maxlength="40" required></label><label>Senha (mínimo 12 caracteres) <input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><label>Convite ou token inicial do proprietário <input name="invite" type="password" autocomplete="off" required></label><button type="submit">Criar conta</button></form></details><div data-private hidden><p data-identity></p><button type="button" data-logout>Sair da conta</button><button type="button" data-invite hidden>Gerar convite de 24 horas</button><p data-code></p><div data-providers></div><details><summary>Meu histórico de consumo</summary><button type="button" data-usage>Atualizar histórico</button><div data-history></div></details></div><p role="status" aria-live="polite" data-status></p>';
  document.querySelector('main').append(settings);
  const controls=document.querySelector('.controls'),stage=document.querySelector('.stage');
  const sel=library.querySelector('select'),msg=library.querySelector('[data-message]');
  const notice=settings.querySelector('[data-status]'),privateArea=settings.querySelector('[data-private]');
  const login=settings.querySelector('[data-login]'),signup=settings.querySelector('[data-signup]');
  const registration=settings.querySelector('[data-register]');
  const invite=settings.querySelector('[data-invite]'),code=settings.querySelector('[data-code]');
  const providers=settings.querySelector('[data-providers]'),history=settings.querySelector('[data-history]');
  let disconnectPanel,account,busy=false;
  function view(show){if(active||busy)return;settings.hidden=!show;controls.hidden=stage.hidden=show;if(show)settings.scrollIntoView({block:'start'});}
  library.querySelector('[data-settings]').onclick=()=>view(true);
  settings.querySelector('[data-back]').onclick=()=>view(false);
  function resetPrivate(){
    disconnectPanel?.();disconnectPanel=undefined;providers.replaceChildren();history.replaceChildren();code.textContent='';
    sel.replaceChildren();library.querySelector('[data-task-list]').replaceChildren();account=undefined;
    privateArea.hidden=true;login.hidden=registration.hidden=false;
    library.querySelector('[data-user]').textContent='Entre na sua conta para salvar e abrir projetos.';
    // Prevent the next account on the same device from inheriting a private board or export.
    clearMovie();kind.value='assisted';theme.value=PHONE_TITLE;get('script').value=PHONE_SCRIPT;
    get('assisted-input').hidden=false;get('multi-controls').hidden=true;
    try{setBoard(phonePilot());imported=true;}catch{editor.value='';board=undefined;imported=false;}
  }
  aiRequest=async(path,body)=>{
    try{return await client.api(path,body)}
    catch(e){if(account&&!client.hasSession()){resetPrivate();notice.textContent='Sessão expirada. Entre novamente.';}throw e;}
  };
  function showAccount(info){
    account=info;login.hidden=registration.hidden=true;privateArea.hidden=false;
    library.querySelector('[data-user]').textContent='Conta: '+info.username;
    settings.querySelector('[data-identity]').textContent='Sessão de '+info.username;
    invite.hidden=!info.admin;
    providers.replaceChildren();
    mountProviderPanel(providers,aiRequest,fn=>{disconnectPanel=fn;}).open=true;
  }
  for(const [form,mode] of [[login,'login'],[signup,'register']]){
    form.onsubmit=async e=>{
      e.preventDefault();if(busy||active)return;busy=true;
      const button=form.querySelector('button');button.disabled=true;
      const data=Object.fromEntries(new FormData(form));
      form.reset();
      try{showAccount(await client.authenticate(mode,data));notice.textContent='Conta conectada.'}
      catch(error){notice.textContent=error.message}
      finally{busy=false;button.disabled=false;}
    };
  }
  settings.querySelector('[data-logout]').onclick=async()=>{
    if(active||busy)return;busy=true;disconnectPanel?.();
    try{await client.logout();notice.textContent='Sessão encerrada.'}
    catch{notice.textContent='Sessão apagada deste navegador; não foi possível confirmar revogação no servidor.'}
    finally{resetPrivate();busy=false;}
  };
  invite.onclick=async()=>{try{const result=await aiRequest('/api/auth/invite',{});code.textContent='Convite (uso único): '+result.invite;notice.textContent='Compartilhe apenas com a pessoa convidada.'}catch(e){notice.textContent=e.message}};
  settings.querySelector('[data-usage]').onclick=async()=>{
    try{
      const rows=await aiRequest('/api/ai/usage');history.replaceChildren();
      for(const row of rows){
        const p=document.createElement('p');
        p.textContent=new Date(row.created_at).toLocaleString('pt-BR')+' · '+row.provider+' / '+row.model+' · '+row.status+' · '+(row.input_tokens??'—')+' / '+(row.output_tokens??'—')+' tokens';
        history.append(p);
      }
      if(!rows.length)history.textContent='Nenhuma chamada registrada.';
    }catch(e){notice.textContent=e.message}
  };
  async function refreshProjects(){
    const entries=await aiRequest('/api/projects');
    sel.replaceChildren(...entries.map(p=>new Option(p.title,p.id)));
    msg.textContent=entries.length?'Projetos carregados.':'Nenhum projeto salvo.';
  }
  function action(selector,fn){library.querySelector(selector).onclick=async()=>{
    if(active||busy)return;busy=true;
    try{await fn()}catch(e){msg.textContent=e.message}finally{busy=false}
  };}
  action('[data-tasks]',async()=>{
    const rows=await aiRequest('/api/jobs'), list=library.querySelector('[data-task-list]');
    list.replaceChildren();
    for(const row of rows){
      const item=document.createElement('div'), label=document.createElement('p');
      label.textContent=row.id.slice(0,8)+' · '+row.provider+' · '+row.status+(row.errorCode?' · '+row.errorCode:'');
      item.append(label);list.append(item);
      if(row.status==='succeeded'){
        const button=document.createElement('button');button.type='button';button.textContent='Abrir resultado';
        button.onclick=async()=>{if(active||busy)return;busy=true;try{
          const job=await aiRequest('/api/jobs/'+encodeURIComponent(row.id));
          if(job.result?.board)setBoard(compileAI(job.result));
          else if(job.provider==='assisted')setBoard(validateBoard(job.result));
          else throw Error('Esta tarefa é um teste de provedor, não um storyboard.');
          imported=true;get('clear').disabled=false;msg.textContent='Resultado recuperado. Pronto para renderizar.';
        }catch(e){msg.textContent=e.message}finally{busy=false}};
        item.append(button);
      }else if(['queued','running'].includes(row.status)){
        const button=document.createElement('button');button.type='button';button.textContent='Cancelar tarefa';
        button.onclick=async()=>{try{await aiRequest('/api/jobs/'+encodeURIComponent(row.id)+'/cancel',{});label.textContent='Cancelamento solicitado';button.disabled=true}catch(e){msg.textContent=e.message}};
        item.append(button);
      }
    }
    if(!rows.length)list.textContent='Nenhuma tarefa.';
  });
  action('[data-load]',refreshProjects);
  action('[data-save]',async()=>{
    const storyboard=validateBoard(JSON.parse(editor.value||JSON.stringify(board)));
    await aiRequest('/api/projects',{title:storyboard.title.slice(0,160),storyboard});
    await refreshProjects();msg.textContent='Storyboard salvo.';
  });
  action('[data-open]',async()=>{
    if(!sel.value)return;
    const project=await aiRequest('/api/projects/'+encodeURIComponent(sel.value));
    setBoard(validateBoard(project.storyboard));imported=true;get('clear').disabled=false;msg.textContent='Projeto carregado.';
  });
}catch(error){status(error.message);}
