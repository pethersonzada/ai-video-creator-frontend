import './style.css';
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

let board, composite, imported = false, active, movieURL;

function status(message, amount) {
  get('status').textContent = message;
  progress.hidden = amount === undefined;
  if (amount !== undefined) progress.value = amount;
}

function clearMovie() {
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
  composite.draw(scene.action, .8 + index * 3, .53, scene.lines[0], index === 0, 0, scene.blocking?.[0], .65);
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
  drawScene();
}

function setBusy(busy) {
  for (const id of ['theme', 'kind', 'size', 'make', 'plan', 'use', 'board', 'board-file', 'scene', 'cinematic', 'chatgpt-login', 'chatgpt-models', 'codex-model', 'plan-only']) get(id).disabled = busy;
  get('clear').disabled = busy || !imported;
  cancel.hidden = !busy;
}

async function fromTopic(signal) {
  if (kind.value === 'codex') {
    if (!get('plan-only').checked) throw Error('Confirme a desativação dos créditos adicionais nas configurações de uso do ChatGPT.');
    const model = get('codex-model').value;
    if (!model) throw Error('Conecte o ChatGPT e selecione um modelo.');
    return validateBoard(await codexGenerate(theme.value, model, status, signal));
  }
  return kind.value === 'facts' ? research(theme.value, signal) : fiction(theme.value);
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
    }
    controller.signal.throwIfAborted();
    if (!exportMovie) {
      status(`Prévia pronta · ${board.scenes.length} cenas`);
      return;
    }
    const { renderMovie } = await import('./export.js');
    const movie = await renderMovie(board, Number(get('size').value), status, controller.signal);
    controller.signal.throwIfAborted();
    clearMovie();
    movieURL = URL.createObjectURL(movie);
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
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  run(true);
});
get('plan').addEventListener('click', () => run(false));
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
  get('codex-controls').hidden = kind.value !== 'codex';
  if (kind.value === 'codex') { get('mode-hint').textContent = 'O Codex dirige as cenas; o motor local renderiza o MP4.'; authAction(false); return; }
  get('mode-hint').textContent = kind.value === 'facts'
    ? 'Digite o título exato do artigo em português. O resumo vai para o storyboard editável.'
    : 'Uma história em cinco cenas com imagens geradas em 3D.';
});
sceneSelect.addEventListener('change', drawScene);
cancel.addEventListener('click', () => active?.abort());
try {
  setBoard(fiction(theme.value));
} catch (error) {
  status(`Prévia 3D indisponível neste navegador. ${error.message}`);
}

const projectApi = import.meta.env.VITE_API_URL;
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
      <p role="status"></p>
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
    const [loadButton, saveButton, openButton] = library.querySelectorAll('button');
    async function requestProject(path, data) {
      const response = await fetch(`${endpoint.href.replace(/\/$/, '')}/api/projects${path}`, {
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        method: data === undefined ? 'GET' : 'POST',
        headers: { Authorization: `Bearer ${token.value}`, 'Content-Type': 'application/json' },
        body: data === undefined ? undefined : JSON.stringify(data),
      });
      if (!response.ok) {
        if (response.status === 401) throw new Error('Token do proprietário inválido.');
        throw new Error(`Falha ao acessar projetos (HTTP ${response.status}).`);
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
        if (!token.value) {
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
    onProjectAction(loadButton, refreshProjects);
    onProjectAction(saveButton, async () => {
      const storyboard = validateBoard(JSON.parse(editor.value || JSON.stringify(board)));
      await requestProject('', { title: (storyboard.title?.trim() || theme.value.trim() || 'Storyboard sem título').slice(0, 160), storyboard });
      message.textContent = 'Storyboard salvo.';
    });
    onProjectAction(openButton, async () => {
      if (!projects.value) return;
      const project = await requestProject('/' + encodeURIComponent(projects.value));
      useStoryboard(JSON.stringify(project.storyboard));
      message.textContent = 'Storyboard carregado no editor.';
    });
  }
}
