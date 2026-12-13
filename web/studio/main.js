import './style.css';
import './refinement.js';
import {mountProduction} from './production-panel.js';
import { mountWorkspace } from './workspace.js';
import {compileAI,waitJob,mountProviderPanel} from './multi.js';
import {createAccountClient} from './account.js';
import {newProof,redirectGoogle,takeGoogleReturn} from './google.js';
import {native,vault,nativeApp,nativeEndpoint,nativeReturn} from './native.js';
import {mountUpdates} from './updates.js';
import {saveVideoToGallery} from './native-media.js';
let googleReturn,googleReturnError;
try{googleReturn=takeGoogleReturn()}catch(e){googleReturnError=e.message}
let aiRequest, productionPanel;
import {subtitles} from './subtitles.js';
import { assisted, phonePilot, PHONE_TITLE, PHONE_SCRIPT } from './assisted.js';
import { request as localRequest, connect as localConnect, generate as codexGenerate } from './codex.js';
import deepSignal from './deep-signal.json';
import { fiction, research, sourceURL, validateBoard, worldFor, WORLDS } from './story.js';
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

let board, composite, imported = false, active, movieURL, subtitleURL, movieBlob;
const gallery=document.createElement('button');gallery.type='button';gallery.textContent='Salvar MP4 na galeria';gallery.hidden=true;download.after(gallery);
gallery.onclick=async()=>{if(!movieBlob||active||document.body.dataset.account!=='signed-in')return;const controller=new AbortController();active=controller;setBusy(true);gallery.disabled=true;try{await saveVideoToGallery(movieBlob,download.download,n=>status('Gravando na galeria',n),controller.signal);status('Vídeo salvo na galeria do Android.')}catch(e){status(e.message)}finally{active=undefined;setBusy(false);gallery.disabled=false;}};

function status(message, amount) {
  get('status').textContent = message;
  progress.hidden = amount === undefined;
  if (amount !== undefined) progress.value = amount;
}

function clearMovie() {
  movieBlob=undefined;gallery.hidden=true;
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

const workspace = mountWorkspace({
  create(topic, options = {}) {
    if (active||document.body.dataset.account!=='signed-in') return false;
    theme.value = topic;
    const canUseAI = document.body.dataset.account === 'signed-in';
    const method = options.method;
    kind.value = ['multi','fiction','assisted','facts'].includes(method) ? method : canUseAI ? 'multi' : 'fiction';
    if (options.duration !== undefined) get('duration').value = options.duration;
    if (options.style) get('world-style').value = options.style;
    if (options.strategy) get('multi-mode').value = options.strategy;
    kind.dispatchEvent(new Event('change'));
    status('Ideia pronta. Gere o roteiro para atualizar a prévia.');
    return true;
  },
  projectTab() {
    if (document.body.dataset.account === 'signed-in') document.querySelector('[data-load]')?.click();
  },
});

const sequence = get('sequence');
const timelineSeek = get('timeline-seek');
let cueSpans = [], estimateTotal = 0;
function formatTime(seconds) {
  const n = Math.max(0, Math.floor(seconds));
  return String(Math.floor(n/60)).padStart(2,'0') + ':' + String(n%60).padStart(2,'0');
}
function buildEstimate() {
  const weights = board.scenes.flatMap((scene, si) => scene.lines.map((line, ci) => ({si,ci,weight:Math.max(1,line.trim().split(/\s+/).length)})));
  const sum = weights.reduce((n,c)=>n+c.weight,0) || 1;
  estimateTotal = board.duration || sum/2.3;
  let cursor = 0;
  cueSpans = weights.map(c=>{const start=cursor; cursor += c.weight/sum*estimateTotal; return {...c,start,end:cursor};});
}
function syncTimeline() {
  const si=Number(sceneSelect.value)||0, ci=Number(get('cue').value)||0;
  const span=cueSpans.find(c=>c.si===si&&c.ci===ci);
  const phase=Number(get('phase').value)/100;
  const elapsed=span?span.start+(span.end-span.start)*phase:0;
  timelineSeek.value=String(Math.round(estimateTotal?elapsed/estimateTotal*1000:0));
  get('timeline-time').textContent=formatTime(elapsed)+' / '+formatTime(estimateTotal)+' est.';
  const parts=cueSpans.filter(c=>c.si===si);
  const sceneStart=parts[0]?.start??0, sceneEnd=parts.at(-1)?.end??1;
  for (const button of sequence.children) if(Number(button.value)===si) button.style.setProperty('--scene-playhead',String(Math.max(0,Math.min(100,(elapsed-sceneStart)/Math.max(.01,sceneEnd-sceneStart)*100)))+'%');
}
function updateSequence() {
  for (const button of sequence.children) button.setAttribute('aria-pressed', String(button.value === sceneSelect.value));
  get('scene-prev').disabled=Boolean(active)||Number(sceneSelect.value)<=0;
  get('scene-next').disabled=Boolean(active)||Number(sceneSelect.value)>=sequence.children.length-1;
}
const previewPlay = get('preview-play');
let previewStarted, previewFrame;
function stopPreview() {
  cancelAnimationFrame(previewFrame);
  previewStarted = undefined;
  previewPlay.textContent = 'Reproduzir ação';
  previewPlay.setAttribute('aria-pressed', 'false');
}
previewPlay.onclick = () => {
  if (previewStarted !== undefined) return stopPreview();
  if (!composite || active) return;
  previewStarted = performance.now();
  previewPlay.textContent = 'Pausar ação';
  previewPlay.setAttribute('aria-pressed', 'true');
  const tick = now => {
    if (active || !composite || document.querySelector('.studio').hidden) return stopPreview();
    get('phase').value = String(Math.min(100, Math.max(0, (now - previewStarted) / 25)));
    drawScene();
    if (Number(get('phase').value) >= 100) stopPreview();
    else previewFrame = requestAnimationFrame(tick);
  };
  previewFrame = requestAnimationFrame(tick);
};
function populateSequence() {
  buildEstimate();
  sequence.replaceChildren(...board.scenes.map((scene, index) => {
    const button = document.createElement('button');
    const number = document.createElement('span');
    const title = document.createElement('strong');
    const count = document.createElement('small');
    const thumb = document.createElement('canvas');
    thumb.width=144; thumb.height=88; thumb.className='scene-thumb'; thumb.setAttribute('aria-hidden','true');
    number.className='clip-number';
    const clip = document.createElement('div'); clip.className='clip-frame'; clip.append(thumb,number);
    button.type = 'button';
    button.value = String(index);
    number.textContent = String(index + 1).padStart(2, '0');
    title.textContent = scene.label;
    const spans=cueSpans.filter(c=>c.si===index);
    count.textContent = formatTime((spans.at(-1)?.end??0)-(spans[0]?.start??0))+' est. · '+scene.lines.length+' '+(scene.lines.length===1?'fala':'falas');
    button.append(clip, title, count);
    button.onclick = () => {
      if (active) return;
      sceneSelect.value = button.value;
      updateCues();
    };
    return button;
  }));
  updateSequence();
}
function copyFrame(target) {
  const ctx=target.getContext('2d');
  const height=Math.min(preview.height,Math.round(preview.width*target.height/target.width));
  ctx.drawImage(preview,0,Math.floor((preview.height-height)/2),preview.width,height,0,0,target.width,target.height);
}
function renderThumbnails() {
  if(!composite)return;
  for (const [index,scene] of board.scenes.entries()) {
    composite.draw(scene.action,.8+index*3+1.5,.5,scene.lines[0],false,.5,scene.blocking?.[0],.5);
    const target=sequence.children[index]?.querySelector('canvas'); if(target) copyFrame(target);
    if(index===0){const current=get('current-thumb'); copyFrame(current); current.hidden=false;}
  }
}
function moveScene(delta) {
  if(active||!board)return;
  const index=Math.max(0,Math.min(board.scenes.length-1,Number(sceneSelect.value)+delta));
  sceneSelect.value=String(index);get('phase').value='0';updateCues();
  sequence.children[index]?.scrollIntoView({block:'nearest',inline:'nearest'});
}
get('scene-prev').onclick=()=>moveScene(-1);
get('scene-next').onclick=()=>moveScene(1);
timelineSeek.addEventListener('input',()=>{
  if(active||!cueSpans.length)return;
  stopPreview();
  const time=Number(timelineSeek.value)/1000*estimateTotal;
  const span=cueSpans.find(c=>time<c.end)||cueSpans.at(-1);
  if(Number(sceneSelect.value)!==span.si){sceneSelect.value=String(span.si);updateCues();}
  get('cue').value=String(span.ci);
  get('phase').value=String(Math.round(Math.min(1,Math.max(0,(time-span.start)/Math.max(.001,span.end-span.start)))*100));
  drawScene();
});

function drawScene() {
  if (!composite) return;
  const index = Number(sceneSelect.value);
  const scene = board.scenes[index];
  const cue=Number(get('cue').value)||0;
  const phase=Number(get('phase').value)/100;
  composite.draw(scene.action, .8 + index * 3 + phase*3, phase, scene.lines[cue], index===0,phase,scene.blocking?.[cue],phase);
  syncTimeline();
}

function updateCues(){
  stopPreview();
  const scene=board.scenes[Number(sceneSelect.value)];
  get('cue').replaceChildren(...scene.lines.map((line,i)=>new Option((i+1)+'. '+line.slice(0,70),i)));
  updateSequence();
  drawScene();
}
function setBoard(next) {
  const thumbnail=get('current-thumb'); thumbnail.hidden=true; thumbnail.getContext('2d').clearRect(0,0,thumbnail.width,thumbnail.height);
  clearMovie();
  board = next;
  editor.value = JSON.stringify(board, null, 2);
  get('studio-title').textContent = board.title;
  document.querySelector('[data-current-project]').textContent = board.title;
  sceneSelect.replaceChildren(...board.scenes.map((scene, index) => new Option(scene.label, index)));
  populateSequence();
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
  try { renderThumbnails(); } catch(error) { console.warn('Miniaturas:',error.message); }
  updateCues();
  get('publish-title').value=board.title;
  get('publish-description').value=board.scenes[0].lines.join(' ');
  get('publish-tags').value=board.kind==='fiction'?'#ficcao #animacao #historia':'#educacao #animacao';
}

function setBusy(busy) {
  if (busy) stopPreview();
  previewPlay.disabled = busy;
  timelineSeek.disabled = busy;
  get('scene-prev').disabled=busy||Number(sceneSelect.value)<=0;
  get('scene-next').disabled=busy||Number(sceneSelect.value)>=sequence.children.length-1;
  for (const button of sequence.children) button.disabled = busy;
  for (const id of ['theme', 'kind', 'multi-mode', 'duration', 'voice', 'world-style', 'script', 'phone-pilot', 'cue', 'phase', 'size', 'make', 'plan', 'use', 'board', 'board-file', 'scene', 'cinematic', 'chatgpt-login', 'chatgpt-models', 'codex-model', 'plan-only']) get(id).disabled = busy;
  get('clear').disabled = busy || !imported;
  cancel.hidden = !busy;
}

async function fromTopic(signal) {
  if(kind.value==='multi'){
    if(!aiRequest)throw Error('Backend privado indisponível.');
    const job=await waitJob(aiRequest,{provider:'multi',contract:'cinema-v2',mode:get('multi-mode').value,theme:theme.value,duration:Number(get('duration').value)||75},status,signal);
    return compileAI(job.result,{world:get('world-style').value,theme:theme.value});
  }
  if(kind.value==='assisted'){
    const selected=get('world-style').value;
    const result=assisted(theme.value,get('script').value,{duration:Number(get('duration').value)||undefined,world:WORLDS.includes(selected)?selected:worldFor(theme.value),cinema:true});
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
  if(document.body.dataset.account!=='signed-in')return;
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
      workspace.studioView('preview');
      status(`Prévia pronta · ${board.scenes.length} cenas`);
      return;
    }
    const { renderMovie } = await import('./export.js');
    // Release preview WebGL context before allocating the export context.
    composite?.dispose();composite=undefined;
    let srt;const voices=[];
    const size=get('size').value, width=size==='720-cinema'?720:Number(size);
    const movie = await renderMovie(board,width,status,controller.signal,{resourceProfile:size==='720-cinema'?'cinema-720':undefined,voiceId:get('voice').value,onVoice:v=>voices.push(v.voice),onTimeline:timeline=>{srt=subtitles(timeline);}});
    controller.signal.throwIfAborted();
    clearMovie();
    movieBlob=movie;
    movieURL = URL.createObjectURL(movie);
    if(native&&vault){try{gallery.hidden=!(await vault.capabilities()).gallery;}catch{gallery.hidden=true;}}
    if(srt){subtitleURL=URL.createObjectURL(new Blob([srt],{type:'text/plain;charset=utf-8'}));get('subtitles').href=subtitleURL;get('subtitles').hidden=false;}
    player.src = movieURL;
    download.href = movieURL;
    download.download = `${board.title.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'video'}.mp4`;
    player.hidden = download.hidden = false;
    preview.hidden = get('scene-control').hidden = true;
    status('MP4 pronto para baixar.');
    try{await productionPanel?.recordMovie({board,movie,srt,voices});}catch(error){console.warn('Coleção de episódios:',error.message);}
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
  if(kind.value==='multi'){get('mode-hint').textContent='IA real no backend. Configure os provedores; o ambiente selecionado orienta a direção visual.';return;}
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
get('metadata').onclick=()=>downloadFile(new Blob([JSON.stringify({title:get('publish-title').value,description:get('publish-description').value,hashtags:get('publish-tags').value,reviewSynthetic:get('synthetic').checked,voice:get('voice').value,voiceAttribution:get('voice').value==='pt_BR-edresson-low'?'Edresson TTS-Portuguese-Corpus · CC BY 4.0 · https://github.com/Edresson/TTS-Portuguese-Corpus':get('voice').value==='piper-faber-2026'?'Piper Faber · Hi-Fi TTS, Cori Samuel, reader 92 · CC BY 4.0 · https://www.openslr.org/109/':get('voice').value==='pt_BR-faber-medium'?'Piper Faber histórico · gravações CC0, base Lessac':'Kokoro-82M · Apache-2.0 · https://huggingface.co/hexgrad/Kokoro-82M (Studio V2; contingência Piper Faber 2026, Hi-Fi TTS reader 92, CC BY 4.0)'},null,2)],{type:'application/json'}),'publicacao.json');
cancel.addEventListener('click', () => active?.abort());
try {
  get('script').value=PHONE_SCRIPT;
  setBoard(phonePilot());
  imported=true;
  get('clear').disabled=false;
} catch (error) {
  status(`Prévia 3D indisponível neste navegador. ${error.message}`);
}

const projectApi = native?nativeEndpoint():(import.meta.env.VITE_API_URL || location.origin);
try{
  const endpoint=new URL(projectApi,location.origin);
  const client=createAccountClient(endpoint,fetch,vault);
  const library=document.createElement('section');
  library.id='project-panel';
  library.innerHTML='<h1 tabindex="-1">Meus projetos</h1><div class="project-items" data-project-list></div><p data-user>Entre na sua conta para salvar e abrir projetos.</p><button type="button" data-settings>Minha conta e provedores</button><button type="button" data-load>Carregar projetos</button><button type="button" data-tasks>Minhas tarefas</button><div data-task-list></div><button type="button" data-save>Salvar storyboard</button><select aria-label="Projeto salvo" hidden></select><button type="button" data-open hidden>Abrir projeto</button><p role="status" data-message></p>';
  document.querySelector('[data-screen=projetos]').append(library);
  const settings=document.createElement('section');
  settings.className='account-settings';settings.hidden=true;
  settings.innerHTML='<button type="button" data-back>Voltar ao estúdio</button><h1 tabindex="-1">Minha conta</h1><p class="hint">Entre para abrir projetos salvos e gerenciar seus provedores de IA.</p><div data-google-public><button type="button" class="google-button" data-google-login disabled><img src="./studio-media/google-g.png" width="20" height="20" alt="" referrerpolicy="no-referrer">Continuar com Google</button><p class="hint" data-google-status>Verificando disponibilidade do Google…</p><a href="/privacidade.html" target="_blank" rel="noopener noreferrer">Privacidade</a></div><form data-enroll hidden><p data-enroll-name></p><label>Usuário <input name="username" autocomplete="username" minlength="3" maxlength="40" required></label><label>Senha local para recuperação <input name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label><label>Convite <input name="invite" type="password" autocomplete="off" required></label><button type="submit">Criar conta vinculada</button><button type="button" data-enroll-cancel>Cancelar</button></form><form data-login><label>Usuário <input name="username" autocomplete="username" minlength="3" maxlength="40" required></label><label>Senha <input name="password" type="password" autocomplete="current-password" minlength="12" maxlength="128" required></label><button type="submit">Entrar</button></form><details data-register><summary>Criar conta por convite</summary><form data-signup><label>Usuário <input name="username" autocomplete="username" minlength="3" maxlength="40" required></label><label>Senha (mínimo 12 caracteres) <input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><label>Convite ou código inicial de ativação <input name="invite" type="password" autocomplete="off" required></label><button type="submit">Criar conta</button></form></details><div data-private hidden><p data-identity></p><div data-google-private hidden><img data-photo hidden width="48" height="48" referrerpolicy="no-referrer" alt="Foto do perfil"><p data-google-profile></p><form data-google-confirm><label>Confirme sua senha local <input type="password" name="password" autocomplete="current-password" minlength="12" maxlength="128" required></label><button type="submit" data-google-link>Vincular Google</button></form></div><button type="button" data-logout>Sair da conta</button><button type="button" data-invite hidden>Gerar convite de 24 horas</button><p data-code></p><section class="provider-section"><h2>Provedores de IA</h2><p class="hint">As chaves ficam protegidas no servidor e podem ser substituídas nas configurações abaixo.</p><div data-providers></div></section><details><summary>Meu histórico de consumo</summary><button type="button" data-usage>Atualizar histórico</button><div data-history></div></details></div><p role="status" aria-live="polite" data-status></p>';
  const accountPage = document.querySelector('[data-screen=conta]');
  const poster = document.createElement('figure');
  poster.className = 'account-poster';
  poster.innerHTML = '<img src="./studio-media/estacao.webp" alt="" width="480" height="554"><figcaption><strong>Uma ideia. Muitas cenas.</strong><span>Quadro produzido no próprio estúdio.</span></figcaption>';
  accountPage.append(poster, settings);
  const privateControls = settings.querySelector('[data-private]');
  const providerSection = privateControls.querySelector('.provider-section');
  const usageSection = privateControls.querySelector('details');
  const settingsNav = document.createElement('nav');
  settingsNav.className = 'settings-nav';
  settingsNav.setAttribute('aria-label', 'Configurações da conta');
  privateControls.prepend(settingsNav);
  const identityControls = [...privateControls.children].filter(node =>
    ![settingsNav, providerSection, usageSection].includes(node));
  const preferences = document.createElement('section');
  preferences.className = 'preferences-section';
  const preferencesTitle = document.createElement('h2');
  preferencesTitle.textContent = 'Preferências do estúdio';
  preferences.append(preferencesTitle);
  const preferenceFields = [
    ['duration', 'Duração'], ['voice', 'Voz'], ['world-style', 'Ambiente'], ['size', 'Resolução MP4'], ['multi-mode', 'Estratégia de geração'],
  ].map(([id, label]) => {
    const source = get(id);
    const wrapper = document.createElement('label');
    const field = source.cloneNode(true);
    field.removeAttribute('id');
    wrapper.append(label, field);
    field.onchange = () => {
      if (active) { field.value = source.value; return; }
      source.value = field.value;
      source.dispatchEvent(new Event('change'));
    };
    preferences.append(wrapper);
    return [source, field];
  });
  if(native&&vault){const diag=document.createElement('p');const check=document.createElement('button');check.type='button';check.textContent='Diagnóstico Android';check.onclick=async()=>{try{const c=await vault.capabilities();diag.textContent='Android API '+c.sdk+' · RAM disponível '+c.availableMiB+' MiB / '+c.totalMiB+' MiB · térmico '+(c.thermal??'indisponível')+' · encoders de hardware listados: H.264 '+(c.hardwareAvcListed?'sim':'não')+', AAC '+(c.hardwareAacListed?'sim':'não')+'. Renderização ainda pela WebView.'}catch(e){diag.textContent=e.message}};preferences.append(check,diag);}
  privateControls.append(preferences);
  const settingsGroups = [identityControls, [providerSection], [usageSection], [preferences]];
  const settingsButtons = ['Perfil e segurança','Provedores','Consumo','Preferências'].map((label, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = () => selectSettings(index);
    settingsNav.append(button);
    return button;
  });
  function selectSettings(index) {
    settingsGroups.forEach((group, slot) => {
      if (slot !== 0) for (const node of group) node.hidden = slot !== index;
    });
    privateControls.dataset.settingsTab = String(index);
    settingsButtons.forEach((button, slot) => button.setAttribute('aria-pressed', String(slot === index)));
    if (index === 2) usageSection.open = true;
    if (index === 3) for (const [source, field] of preferenceFields) field.value = source.value;
  }
  selectSettings(0);

  settings.hidden = false;
  const sel=library.querySelector('select'),msg=library.querySelector('[data-message]');
  const notice=settings.querySelector('[data-status]'),privateArea=settings.querySelector('[data-private]');
  const login=settings.querySelector('[data-login]'),signup=settings.querySelector('[data-signup]');
  const registration=settings.querySelector('[data-register]');
  const invite=settings.querySelector('[data-invite]'),code=settings.querySelector('[data-code]');
  const providers=settings.querySelector('[data-providers]'),history=settings.querySelector('[data-history]');
  let disconnectPanel,account,busy=false,googleEnabled=false,linked=false,enrollment=null;
  mountUpdates({parent:preferences,recovery:settings.querySelector('[data-google-public]'),isBusy:()=>Boolean(active||productionPanel?.isBusy?.()||busy)});
  const projectThumbs=new Map();
  function rememberThumb(id){const c=get('current-thumb');if(!c.hidden)projectThumbs.set(String(id),c.toDataURL('image/webp',.75));}
  const googlePublic=settings.querySelector('[data-google-public]'),googlePrivate=settings.querySelector('[data-google-private]'),googleLogin=settings.querySelector('[data-google-login]'),enroll=settings.querySelector('[data-enroll]'),confirm=settings.querySelector('[data-google-confirm]');
  async function profile(){
    if(!googleEnabled||!account)return;
    try{const p=await aiRequest('/api/auth/google/profile');linked=p.linked;googlePrivate.hidden=false;
      settings.querySelector('[data-google-profile]').textContent=p.linked?((p.name||'Google')+' · '+p.email):'Google não vinculado';
      const photo=settings.querySelector('[data-photo]');photo.hidden=!p.picture;if(p.picture)photo.src=p.picture;else photo.removeAttribute('src');
      settings.querySelector('[data-google-link]').textContent=linked?'Desvincular Google':'Vincular Google';
    }catch(e){notice.textContent=e.message}
  }
  async function startGoogle(password){if(native&&vault?.appLinks){const link=await vault.appLinks();if(link.stateObservable&&!link.verified)throw Error('Login Google indisponível: associação App Links pendente. Entre com sua senha.');}const browser=newProof();const result=await client.api(password?'/api/auth/google/link':'/api/auth/google/start',password?{browser,password}:{browser},Boolean(password));if(native){if(!vault)throw Error('Autenticação Android indisponível.');await vault.openOAuth({url:result.url,state:result.state,browser});}else redirectGoogle(result,browser);}
  client.api('/api/auth/google/status',undefined,false).then(r=>{googleEnabled=r.enabled===true;googleLogin.disabled=!googleEnabled;settings.querySelector('[data-google-status]').textContent=googleEnabled?'Entre com sua conta Google.':'Google ainda não configurado.';if(account)profile()}).catch(()=>{settings.querySelector('[data-google-status]').textContent='Google indisponível.'});
  googleLogin.onclick=async()=>{if(busy||active)return;busy=true;try{await startGoogle()}catch(e){notice.textContent=e.message}finally{busy=false}};
  confirm.onsubmit=async e=>{e.preventDefault();if(busy||active)return;busy=true;const password=confirm.elements.password.value;confirm.reset();try{if(linked){const result=await aiRequest('/api/auth/google/unlink',{password});client.accept(result);account=await client.api('/api/auth/status');await client.persist();await profile();notice.textContent='Google desvinculado. Outras sessões revogadas.'}else{await startGoogle(password)}}catch(e){notice.textContent=e.message}finally{busy=false}};
  function cancelEnroll(){enrollment=null;enroll.reset();enroll.hidden=true;login.hidden=registration.hidden=googlePublic.hidden=false;}
  settings.querySelector('[data-enroll-cancel]').onclick=cancelEnroll;
  enroll.onsubmit=async e=>{e.preventDefault();if(!enrollment||busy)return;busy=true;const data=Object.fromEntries(new FormData(enroll));enroll.reset();try{const result=await client.api('/api/auth/google/enroll',{...data,...enrollment},false);client.accept(result);const info=await client.api('/api/auth/status');cancelEnroll();showAccount(info);notice.textContent='Conta criada.'}catch(e){notice.textContent=e.message}finally{busy=false}};
  function view(show) { workspace.navigate(show ? 'conta' : 'estudio'); }
  library.querySelector('[data-settings]').onclick = () => view(true);
  settings.querySelector('[data-back]').onclick = () => view(false);
  document.querySelector('[data-save-current]').onclick = () => {
    if (active || busy) return;
    if (!account) return view(true);
    library.querySelector('[data-save]').click();
    workspace.navigate('projetos');
  };
  function syncAccount(signedIn) {
    workspace.setSession(signedIn);
    settings.dataset.signed = String(signedIn);
    document.querySelector('[data-account-label]').textContent = signedIn ? 'Conta' : 'Entrar';
    settings.querySelector('h1').textContent = signedIn ? 'Minha conta' : 'Entrar no estúdio';
    settings.querySelector('h1 + p').textContent = signedIn
      ? 'Gerencie sua identidade, provedores e preferências.'
      : 'Entre para abrir projetos salvos e gerenciar seus provedores de IA.';
    for (const action of library.querySelectorAll('[data-load], [data-save], [data-tasks]')) action.hidden = !signedIn;
    library.querySelector('[data-settings]').hidden = signedIn;
  }
  if(!native)syncAccount(false);
  function resetPrivate(){
    disconnectPanel?.();disconnectPanel=undefined;providers.replaceChildren();history.replaceChildren();code.textContent='';projectThumbs.clear();
    sel.replaceChildren();library.querySelector('[data-project-list]').replaceChildren();library.querySelector('[data-task-list]').replaceChildren();account=undefined;
    active?.abort();
    syncAccount(false);
    productionPanel?.reset();
    for(const id of ['idea','publish-title','publish-description','publish-tags'])get(id).value='';
    privateArea.hidden=true;googlePrivate.hidden=true;linked=false;confirm.reset();settings.querySelector('[data-photo]').removeAttribute('src');settings.querySelector('[data-google-profile]').textContent='';cancelEnroll();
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
  let validating=false;
  async function revalidate(){if(!account||validating)return;validating=true;try{await aiRequest('/api/auth/status')}catch(e){if(account){await client.logout().catch(()=>{});resetPrivate();notice.textContent='Não foi possível validar a sessão. Entre novamente.';}}finally{validating=false;}}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)revalidate()});
  setInterval(()=>{if(!document.hidden)revalidate()},60000);
  function showAccount(info){
    account=info;
    client.persist().catch(()=>{notice.textContent='Sessão apenas em memória; armazenamento seguro indisponível.';});
    login.hidden=registration.hidden=googlePublic.hidden=true;enroll.hidden=true;privateArea.hidden=false;
    syncAccount(true);
    productionPanel?.connected(info);
    selectSettings(0);
    account=info;login.hidden=registration.hidden=googlePublic.hidden=true;enroll.hidden=true;privateArea.hidden=false;
    library.querySelector('[data-user]').textContent='Conta: '+info.username;
    settings.querySelector('[data-identity]').textContent=info.username;
    invite.hidden=!info.admin;
    providers.replaceChildren();
    mountProviderPanel(providers,aiRequest,fn=>{disconnectPanel=fn;}).open=true;
    profile();
  }
  for(const [form,mode] of [[login,'login'],[signup,'register']]){
    form.onsubmit=async e=>{
      e.preventDefault();if(busy||active)return;busy=true;
      const button=form.querySelector('button');button.disabled=true;
      const data=Object.fromEntries(new FormData(form));
      form.reset();
      try{await client.authenticate(mode,data);showAccount(await client.api('/api/auth/status'));notice.textContent='Conta conectada.'}
      catch(error){if(client.hasSession())await client.logout().catch(()=>{});form.elements.username.value=data.username;notice.textContent=error.message}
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
    const list = library.querySelector('[data-project-list]');
    const owner=account;
    list.replaceChildren(...entries.map((project,index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'project-item';
      const glyph = document.createElement('span');
      glyph.className = 'project-glyph';
      glyph.setAttribute('aria-hidden', 'true');
      const stored=projectThumbs.get(String(project.id));
      if(stored){const img=document.createElement('img');img.src=stored;img.alt='';glyph.append(img);}
      else {
        glyph.innerHTML='<svg class="arrow-icon" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/></svg>';
        // Render at most four actual first frames, from boards already returned by the API.
        // No persistent browser storage, extra network requests, or synthetic placeholder images.
        if(index<4 && project.storyboard?.scenes?.length){
          const schedule=window.requestIdleCallback ? window.requestIdleCallback.bind(window) : ((fn)=>setTimeout(fn,100));
          schedule(()=>{
            if(!glyph.isConnected||owner!==account||active||document.body.dataset.account!=='signed-in')return;
            let renderer;
            try{
              const saved=validateBoard(project.storyboard), canvas=document.createElement('canvas'), scene=saved.scenes[0];
              renderer=createComposite(canvas,saved,180,320,{economical:true,overlays:false,internalWidth:144});
              renderer.draw(scene.action,2.3,.5,scene.lines[0],false,.5,scene.blocking?.[0],.5);
              const cropped=document.createElement('canvas');cropped.width=180;cropped.height=112;
              cropped.getContext('2d').drawImage(canvas,0,104,180,112,0,0,180,112);
              const url=cropped.toDataURL('image/webp',.75);projectThumbs.set(String(project.id),url);
              const img=document.createElement('img');img.src=url;img.alt='';glyph.replaceChildren(img);glyph.classList.remove('avc-no-thumb');
            }catch(error){console.warn('Miniatura de projeto:',error.message);}finally{renderer?.dispose();}
          },{timeout:1000});
        }
      }
      const label = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = project.title;
      label.append(title);
      if (project.storyboard?.duration) {
        const duration = document.createElement('small');
        duration.textContent = project.storyboard.duration + ' s';
        label.append(duration);
      }
      const updated=project.updated_at??project.updatedAt;
      if(updated&&Number.isFinite(Date.parse(updated))){const date=document.createElement('small');date.textContent='Atualizado em '+new Date(updated).toLocaleDateString('pt-BR');label.append(date);}
      if(typeof project.status==='string'&&project.status){const state=document.createElement('small');state.textContent=({draft:'Rascunho',ready:'Pronto',completed:'Concluído',running:'Em andamento',failed:'Falhou'})[project.status]??project.status;label.append(state);}
      button.append(glyph, label);
      button.onclick = () => { sel.value = project.id; library.querySelector('[data-open]').click(); };
      return button;
    }));
    msg.textContent=entries.length?'':'Nenhum projeto salvo. Abra o estúdio e salve seu primeiro roteiro.';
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
          imported=true;get('clear').disabled=false;msg.textContent='Resultado recuperado. Pronto para renderizar.';workspace.navigate('estudio');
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
  async function finishNative(href){
    if(!href)return;
    // Queue early cold-start and foreground callbacks; do not discard during session restore.
    for(let i=0;busy&&i<50;i++)await new Promise(r=>setTimeout(r,100));
    if(busy){notice.textContent='Finalize a operação e reinicie o login Google.';return;}
    let pending;
    try{pending=await nativeReturn(href)}catch{return;}
    if(!pending)return;
    busy=true;
    try{
      const r=await client.api('/api/auth/google/finish',pending,false);
      if(r.status==='invite_required'){syncAccount(false);enrollment={ticket:r.ticket,browser:pending.browser};login.hidden=registration.hidden=googlePublic.hidden=true;enroll.hidden=false;settings.querySelector('[data-enroll-name]').textContent='Google verificado. Informe um convite.';}
      else{client.accept(r);showAccount(await client.api('/api/auth/status'));notice.textContent='Conta conectada com Google.';}
    }catch(e){if(!account)syncAccount(false);notice.textContent=e.message}finally{busy=false}
  }
  if(native){
    (async()=>{let restored=false,queued=[];
      if(nativeApp)await nativeApp.addListener('appUrlOpen',event=>{if(restored)finishNative(event.url);else if(queued.length<4)queued.push(event.url);});
      try{const info=await client.restore();if(info)showAccount(info);else syncAccount(false);}catch{syncAccount(false);notice.textContent='Sessão não validada. Entre novamente.';}
      restored=true;if(nativeApp){const launch=await nativeApp.getLaunchUrl();for(const url of new Set([launch?.url,...queued]))await finishNative(url);}
    })().catch(()=>{if(!account)syncAccount(false);notice.textContent='Retorno Android indisponível.';});
  }
  if(googleReturn||googleReturnError){view(true);if(googleReturnError)notice.textContent=googleReturnError;else{busy=true;const pending=googleReturn;googleReturn=null;client.api('/api/auth/google/finish',pending,false).then(r=>{if(r.status==='invite_required'){enrollment={ticket:r.ticket,browser:pending.browser};login.hidden=registration.hidden=googlePublic.hidden=true;enroll.hidden=false;settings.querySelector('[data-enroll-name]').textContent='Google verificado: '+(r.name||r.email)+'. Informe um convite. Se já tem conta, cancele e vincule pelo login tradicional.'}else{client.accept(r);return client.api('/api/auth/status').then(info=>{showAccount(info);notice.textContent='Conta conectada com Google.'})}}).catch(e=>notice.textContent=e.message).finally(()=>busy=false);}}
  action('[data-load]',refreshProjects);
  action('[data-save]',async()=>{
    const storyboard=validateBoard(JSON.parse(editor.value||JSON.stringify(board)));
    const saved=await aiRequest('/api/projects',{title:storyboard.title.slice(0,160),storyboard});
    if(saved?.id!=null&&JSON.stringify(storyboard)===JSON.stringify(board))rememberThumb(saved.id);
    await refreshProjects();msg.textContent='Storyboard salvo.';
  });
  action('[data-open]',async()=>{
    if(!sel.value)return;
    const project=await aiRequest('/api/projects/'+encodeURIComponent(sel.value));
    setBoard(validateBoard(project.storyboard));rememberThumb(project.id??sel.value);imported=true;get('clear').disabled=false;msg.textContent='Projeto carregado.';
    workspace.navigate('estudio');
  });
}catch(error){document.body.dataset.account='failed';document.querySelector('[data-session-loading]').textContent='Não foi possível iniciar a autenticação.';status(error.message);}


productionPanel=mountProduction({api:(path,body)=>{if(!aiRequest)throw Error('Backend privado indisponível.');return aiRequest(path,body);},isSignedIn:()=>document.body.dataset.account==='signed-in',isBusy:()=>Boolean(active),loadBoard(value){setBoard(validateBoard(value));imported=true;get('clear').disabled=false;get('voice').value='auto';},readBoard:()=>validateBoard(JSON.parse(editor.value)),navigate(){workspace.navigate('estudio');workspace.studioView('preview');},validateBoard,exportMovie:()=>run(true),downloadFile});
