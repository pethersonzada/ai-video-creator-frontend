import { compileDirection } from './cinema-script.js';
import { validateBlocking } from './blocking.js';
import { validateCharacter, validateDirection } from './direction.js';
// Storyboards contain data only. The renderer owns all geometry and materials.
export const WORLDS = ['ocean', 'space', 'forest', 'desert', 'city', 'lab'];
export const ACTIONS = ['arrive', 'search', 'reach', 'reveal', 'leave'];

const themes = {
  ocean: /submers|marinh|oceano|mergulh|atlantida|recife|litoral|navio|peixe|coral|mar\b/,
  space: /espacia|espaco|planeta|galax|cosmic|astron|satelite|estrel|lua\b|buraco negro|marte/,
  forest: /florest|mata\b|arvore|selva|amazon|cogumelo|raposa|bosque/,
  desert: /deserto|duna|piramid|egito|petra|areia|caravana/,
  lab: /laborat|experimento|ciencia|quimica|bacter|atomo|microbi|vacin|robot/,
};

const scripts = {
  ocean: [
    ['Ninguém acendeu as luzes daquela cidade em cem anos.', 'Então uma janela piscou no fundo do mar.'],
    ['Lia desceu até o arco da entrada.', 'Entre as algas, uma corrente puxava a areia para dentro.'],
    ['Ela estendeu a mão para o vidro.', 'Por trás dele, uma esfera acendeu antes do toque.'],
    ['A luz passou de prédio em prédio.', 'A cidade inteira respondeu ao mesmo sinal.'],
    ['Lia voltou à superfície com o registro.', 'Atrás dela, a última janela continuou acesa.'],
  ],
  space: [
    ['O receptor captou uma batida onde não devia haver som.', 'Lia desligou o motor. A batida continuou.'],
    ['Ela caminhou até a borda da cratera.', 'Um objeto flutuava acima da poeira.'],
    ['Lia levantou a mão. O objeto mudou de órbita.', 'Na segunda tentativa, ele respondeu na mesma hora.'],
    ['Três anéis brilharam sobre a superfície.', 'Vistos juntos, eles apontavam para outro lugar.'],
    ['Lia gravou a direção antes de voltar.', 'No receptor, a batida mudou de ritmo.'],
  ],
  forest: [
    ['Todas as árvores viravam para o vento. Menos uma.', 'Lia voltou ao bosque para descobrir por quê.'],
    ['Pegadas brilhavam junto às raízes.', 'A trilha acabava onde começava o mato mais alto.'],
    ['Lia abriu caminho com as mãos.', 'Debaixo de uma folha, uma pedra pulsava.'],
    ['Quando a pedra brilhou, o bosque respondeu.', 'Cada folha apontou por um instante para a clareira.'],
    ['Lia saiu antes que a trilha sumisse.', 'Na lanterna, uma folha continuava brilhando.'],
  ],
  desert: [
    ['O mapa marcava um arco no meio de uma duna vazia.', 'Lia voltou ao lugar quando o sol baixou.'],
    ['Uma faixa de pedra aparecia na areia.', 'O vento revelava uma escada, degrau por degrau.'],
    ['No último degrau, Lia encontrou uma esfera.', 'Ela encaixou a esfera no pedestal.'],
    ['As marcas na pedra começaram a brilhar.', 'A luz desenhou a estrada que a areia havia escondido.'],
    ['Lia marcou a direção antes que o vento voltasse.', 'Ao amanhecer, a escada já tinha sumido.'],
  ],
  lab: [
    ['Lia desligou a máquina. A esfera continuou girando.', 'Ela voltou ao laboratório para repetir a experiência.'],
    ['O instrumento registrava um padrão regular.', 'O mesmo pulso aparecia em dois pontos da sala.'],
    ['Lia moveu um sensor para perto da esfera.', 'A luz mudou no instante em que ela aproximou a mão.'],
    ['Ela repetiu o gesto do outro lado.', 'O padrão acompanhou a mão, mesmo com a máquina desligada.'],
    ['Lia anotou o resultado e a distância.', 'O próximo teste começaria pela única coisa que ainda mudava.'],
  ],
  city: [
    ['Tudo começou com uma mensagem gravada numa vitrine.', 'Lia decidiu seguir a pista antes que a rua fechasse.'],
    ['Na esquina, uma faixa de luz cruzava o chão.', 'Ela seguiu a faixa até um arco sem placa.'],
    ['Havia uma esfera atrás do arco.', 'Quando Lia ergueu a mão, a luz da esfera mudou.'],
    ['As janelas se acenderam na mesma ordem.', 'De cima, o desenho parecia apontar para uma rota.'],
    ['Lia saiu da rua com a rota gravada.', 'Uma janela piscou de novo quando ela virou a esquina.'],
  ],
};

const shotLabels = ['O sinal', 'A busca', 'O primeiro contato', 'A resposta', 'O que ficou'];

export function worldFor(topic) {
  const normalized = topic.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return Object.keys(themes).find(world => themes[world].test(normalized)) ?? 'city';
}

export function normalizeTopic(value) {
  if (typeof value !== 'string') throw Error('Digite um tema.');
  const topic = value.replace(/\s+/g, ' ').trim();
  if (topic.length < 3 || topic.length > 90) throw Error('Use um tema entre 3 e 90 caracteres.');
  return topic;
}

export function fiction(topic, selectedWorld) {
  topic = normalizeTopic(topic);
  const world = WORLDS.includes(selectedWorld)?selectedWorld:worldFor(topic);
  return validateBoard({
    title: topic,
    world,
    kind: 'fiction',
    scenes: scripts[world].map((lines, index) => ({
      action: ACTIONS[index],
      label: shotLabels[index],
      lines: index === 0 && world === 'city'
        ? [`A mensagem na vitrine tinha um título: “${topic}”.`, lines[1]]
        : [...lines],
    })),
  });
}

// Accept a short encyclopedia introduction from an exact, redirected article.
// Keep the source and attribution with the editable board.
export function factBoard(topic, page) {
  if (typeof page?.extract !== 'string' || !Number.isSafeInteger(page.pageid) || page.pageid <= 0)
    throw Error('Nenhum artigo exato em português. Ajuste o termo ou escolha Ficção.');
  const segments = new Intl.Segmenter('pt-BR', { granularity: 'sentence' }).segment(page.extract);
  const lines = Array.from(segments, ({ segment }) => segment.replace(/\s+/g, ' ').trim())
    .filter(segment => segment.length >= 35 && segment.length <= 165)
    .slice(0, 10);
  if (lines.length < 3) throw Error('O artigo não retornou um resumo suficiente para narrar.');
  const pairs = [];
  while (lines.length) pairs.push(lines.splice(0, 2));
  return validateBoard({
    title: topic,
    kind: 'facts',
    world: worldFor(topic),
    source: { title: page.title, pageId: page.pageid },
    scenes: pairs.map((pair, index) => ({
      action: ACTIONS[index],
      label: ['Introdução', 'Contexto', 'Em detalhe', 'Como funciona', 'Resumo'][index],
      lines: pair,
    })),
  });
}

export async function research(topic, signal) {
  topic = normalizeTopic(topic);
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*',
    prop: 'extracts|pageprops', exintro: '1', explaintext: '1', redirects: '1', titles: topic,
  });
  const response = await fetch(`https://pt.wikipedia.org/w/api.php?${params}`, {
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error(`A Wikipédia respondeu HTTP ${response.status}.`);
  const page = (await response.json()).query?.pages?.[0];
  if (page?.pageprops?.disambiguation !== undefined) throw Error('Tema ambíguo. Use o nome exato do artigo.');
  return factBoard(topic, page);
}

export function validateBoard(value) {
  if (!value || typeof value !== 'object') throw Error('Storyboard inválido.');
  if (value.version === 2) return compileDirection(value);
  if (value.version !== undefined && value.version !== 1) throw Error('Versão de storyboard desconhecida.');
  const title = normalizeTopic(value.title);
  if (!WORLDS.includes(value.world) || !['fiction', 'facts'].includes(value.kind))
    throw Error('Mundo ou tipo de storyboard inválido.');
  const source = value.source;
  const duration = value.duration;
  if (duration !== undefined && (!Number.isInteger(duration) || duration < 15 || duration > 90))
    throw Error('Use uma duração inteira entre 15 e 90 segundos.');
  const character = value.character === undefined ? undefined : validateCharacter(value.character);
  if (value.kind === 'facts' && (!Number.isSafeInteger(source?.pageId) || source.pageId <= 0 ||
      typeof source.title !== 'string' || !source.title.trim() || source.title.length > 180))
    throw Error('Informe o título e o identificador do artigo usado.');
  if (!Array.isArray(value.scenes) || value.scenes.length < 2 || value.scenes.length > 5)
    throw Error('O storyboard deve ter de duas a cinco cenas.');
  const scenes = value.scenes.map((scene, index) => {
    if (!ACTIONS.includes(scene?.action) || typeof scene.label !== 'string' ||
        !scene.label.trim() || scene.label.length > 45 ||
        !Array.isArray(scene.lines) || scene.lines.length < 1 || scene.lines.length > 5 ||
        scene.lines.some(line => typeof line !== 'string' || !line.trim() || line.length > 180 ||
          line.split(/\s+/).some(word => word.length > 34)))
      throw Error(`Cena ${index + 1} inválida. Use falas de até 180 caracteres.`);
    const direction = scene.direction === undefined ? undefined : validateDirection(scene.direction, index + 1);
    const blocking = scene.blocking === undefined ? undefined : validateBlocking(scene.blocking, scene.lines.length, index + 1);
    return { action: scene.action, label: scene.label.trim(), lines: scene.lines.map(line => line.trim()),
      ...(direction && { direction }), ...(blocking && { blocking }) };
  });
  if (new Set(scenes.map(scene => scene.action)).size !== scenes.length)
    throw Error('Escolha uma ação diferente para cada cena.');
  const beatIds = scenes.flatMap(scene => (scene.blocking ?? []).map(beat => beat.id));
  if (beatIds.length && (scenes.some(scene => !scene.blocking) || new Set(beatIds).size !== beatIds.length))
    throw Error('A direção exige cobertura integral e identificadores de acontecimentos únicos.');
  return { title, world: value.world, kind: value.kind, ...(duration && { duration }),
    ...(character && { character }), ...(value.kind === 'facts' && {
    source: { title: source.title, pageId: source.pageId },
  }), scenes };
}

export function sourceURL(board) {
  return board.kind === 'facts' ? `https://pt.wikipedia.org/?curid=${board.source.pageId}` : null;
}
