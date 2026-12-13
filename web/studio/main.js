import './style.css';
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
  for (const id of ['theme', 'kind', 'duration', 'voice', 'world-style', 'script', 'phone-pilot', 'cue', 'phase', 'size', 'make', 'plan', 'use', 'board', 'board-file', 'scene', 'cinematic', 'chatgpt-login', 'chatgpt-models', 'codex-model', 'plan-only']) get(id).disabled = busy;
  get('clear').disabled = busy || !imported;
  cancel.hidden = !busy;
}

async function fromTopic(signal) {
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
get('phone-pilot').addEventListener('click',()=>{if(active)return;theme.value=PHONE_TITLE;get('script').value=PHONE_SCRIPT;kind.value='assisted';get('assisted-input').hidden=false;get('duration').value='75';setBoard(phonePilot());imported=true;get('clear').disabled=false;status('Piloto de 75 segundos pronto para exportar.');});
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
  get('assisted-input').hidden = kind.value!=='assisted';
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
if (projectApi) {
  const endpoint = new URL(projectApi, location.origin);
  if (endpoint.protocol === 'https:' || endpoint.origin === location.origin) {
    const library = document.createElement('section');
    library.innerHTML = `<h2>Projetos privados</h2>
      <label>Token do proprietário <input type="password" autocomplete="off"></label>
      <button type="button">Carregar projetos</button>
      <button type="button">Salvar storyboard</button>
      <label>Projeto salvo <select></select></label>
      <button type="button">Abrir projeto</button>
      <button type="button">Desconectar</button>
      <p role="status"></p>
      <fieldset>
        <legend>Geração por IA</legend>
        <label>Modo <select data-mode>
          <option value="auto">Automática</option><option value="economy">Econômica</option>
          <option value="quality">Qualidade</option>
        </select></label>
        <label><input type="checkbox" data-ai-export> Renderizar MP4 ao concluir</label>
        <button type="button" data-ai-models>Consultar provedores</button>
        <button type="button" data-ai-run>Gerar com IA</button>
        <button type="button" data-ai-cancel disabled>Cancelar geração</button>
        <output data-ai-status aria-live="polite"></output>
      </fieldset>
      <p data-connection role="status">Verificando conexão com o servidor…</p>`;
    form.after(library);
    const token = library.querySelector('input');
    const projects = library.querySelector('select');
    const message = library.querySelector('p');
    const connection = library.querySelector('[data-connection]');
    fetch(new URL('/ready', endpoint), {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    }).then(async response => {
      const readiness = response.ok && (await response.json()).status === 'ready';
      connection.textContent = readiness ? 'Servidor conectado.' : 'Servidor indisponível.';
    }).catch(() => {
      connection.textContent = 'Servidor inacessível por este endereço.';
    });
    const [loadButton, saveButton, openButton, disconnectButton] = library.querySelectorAll('button');
    let ownerToken='';
    disconnectButton.onclick=()=>{ownerToken='';token.value='';projects.replaceChildren();message.textContent='Sessão encerrada.';};
    async function requestProject(path, data, resource = 'projects') {
      const response = await fetch(`${endpoint.href.replace(/\/$/, '')}/api/${resource}${path}`, {
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        method: data === undefined ? 'GET' : 'POST',
        headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
        body: data === undefined ? undefined : JSON.stringify(data),
      });
      if (!response.ok) {
        if (response.status === 401) throw new Error('Token do proprietário inválido.');
        const failure = await response.json().catch(() => ({}));
        throw new Error(typeof failure.detail === 'string' ? failure.detail : `Falha na API (HTTP ${response.status}).`);
      }
      return response.json();
    }
    async function refreshProjects() {
      const entries = await requestProject('');
      projects.replaceChildren(...entries.map(entry => new Option(entry.title, entry.id)));
      message.textContent = entries.length ? 'Projetos carregados.' : 'Ainda não há projetos salvos.';
    }
    function onProjectAction(button, action) {
      button.addEventListener('click', async () => {
        if (active) return;
        if(token.value.trim()){ownerToken=token.value.trim();token.value='';}
        if (!ownerToken) {
          message.textContent = 'Informe o token do proprietário.';
          token.focus();
          return;
        }
        const buttons = [loadButton, saveButton, openButton];
        buttons.forEach(item => { item.disabled = true; });
        try {
          await action();
        } catch (error) {
          message.textContent = error.message;
        } finally {
          buttons.forEach(item => { item.disabled = false; });
        }
      });
    }
    const aiStatus = library.querySelector('[data-ai-status]');
    const aiRun = library.querySelector('[data-ai-run]');
    const aiCancel = library.querySelector('[data-ai-cancel]');
    let currentJob;
    onProjectAction(library.querySelector('[data-ai-models]'), async () => {
      const { models } = await requestProject('', undefined, 'providers');
      aiStatus.textContent = models.length ? models.map(model =>
        `${model.provider}/${model.model} · ${model.calls}/${model.dailyLimit} chamadas · ${model.tokens} tokens${model.coolingDown ? ' · em pausa' : ''}`
      ).join(' | ') : 'Nenhum modelo habilitado no servidor.';
    });
    onProjectAction(aiRun, async () => {
      if (aiRun.disabled || currentJob) return;
      aiRun.disabled = true;
      const session = ownerToken;
      try {
        const mode = library.querySelector('[data-mode]').value;
        const job = await requestProject('', { theme: theme.value.trim(), mode }, 'jobs');
        currentJob = job.id;
        aiCancel.disabled = false;
        aiStatus.textContent = 'Tarefa na fila.';
        for (let tick = 0; tick < 400 && ownerToken === session; tick++) {
          const result = await requestProject('/' + job.id, undefined, 'jobs');
          if (ownerToken !== session) break;
          if (result.state === 'done') {
            if (active) throw new Error('Aguarde a exportação atual para abrir o novo storyboard.');
            setBoard(validateBoard(result.storyboard));
            imported = true;
            get('clear').disabled = false;
            aiStatus.textContent = 'Storyboard pronto para renderizar.';
            if (library.querySelector('[data-ai-export]').checked) {
              aiCancel.disabled = true;
              await run(true);
            }
            return;
          }
          if (result.state === 'failed' || result.state === 'cancelled') {
            aiStatus.textContent = result.state === 'failed' ? 'A geração não produziu um storyboard válido.' : 'Geração cancelada.';
            return;
          }
          aiStatus.textContent = result.state === 'queued' ? 'Tarefa na fila.' : `Gerando · ${result.stage} etapa(s) concluída(s).`;
          await new Promise(resolve => setTimeout(resolve, 1500));
        }
        if (ownerToken === session) aiStatus.textContent = `Acompanhe a tarefa ${job.id} no servidor.`;
      } finally {
        currentJob = undefined;
        aiRun.disabled = false;
        aiCancel.disabled = true;
      }
    });
    aiCancel.addEventListener('click', async () => {
      if (!currentJob || !ownerToken) return;
      aiCancel.disabled = true;
      try {
        await requestProject('/' + currentJob + '/cancel', {}, 'jobs');
      } catch (error) {
        aiStatus.textContent = error.message;
        aiCancel.disabled = false;
      }
    });
    onProjectAction(loadButton, refreshProjects);
    onProjectAction(saveButton, async () => {
      const storyboard = validateBoard(JSON.parse(editor.value || JSON.stringify(board)));
      await requestProject('', { title: (storyboard.title?.trim() || theme.value.trim() || 'Storyboard sem título').slice(0, 160), storyboard });
      await refreshProjects();
      message.textContent = 'Storyboard salvo.';
    });
    onProjectAction(openButton, async () => {
      if (!projects.value) return;
      const project = await requestProject('/' + encodeURIComponent(projects.value));
      const next=validateBoard(project.storyboard);setBoard(next);imported=true;get('clear').disabled=false;
      message.textContent = 'Storyboard carregado no editor.';
    });
  }
}
