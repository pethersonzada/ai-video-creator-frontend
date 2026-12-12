import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fiction, factBoard, sourceURL, validateBoard, worldFor } from './story.js';
import { makeTimeline } from './timeline.js';

test('plans portable and editable storyboards from unrelated themes', () => {
  const topics = [
    ['Mistério da cidade submersa', 'ocean'],
    ['Uma noite em Marte', 'space'],
    ['O bosque luminoso', 'forest'],
    ['A estrada da pirâmide', 'desert'],
    ['O laboratório das sombras', 'lab'],
    ['O enigma do relógio', 'city'],
  ];
  for (const [topic, expected] of topics) {
    assert.equal(worldFor(topic), expected);
    const board = fiction(topic);
    assert.equal(board.world, expected);
    assert.equal(board.title, topic);
    assert.equal(board.scenes.length, 5);
    assert.deepEqual(validateBoard(JSON.parse(JSON.stringify(board))), board);
    assert.ok(board.scenes.every(scene => !('image' in scene)));
  }
  assert.notEqual(fiction(topics[0][0]).scenes[0].lines[0], fiction(topics[1][0]).scenes[0].lines[0]);
});

test('provides verifiable attribution for a factual article', () => {
  const page = { pageid: 123, title: 'Satélites', extract:
    'Um satélite artificial é colocado em órbita por seres humanos. ' +
    'Esses instrumentos podem estudar a Terra e outros corpos celestes. ' +
    'Alguns satélites são usados para comunicação entre regiões distantes.' };
  const board = factBoard('Satélites', page);
  assert.equal(board.world, 'space');
  assert.equal(board.scenes.length, 2);
  assert.equal(sourceURL(board), 'https://pt.wikipedia.org/?curid=123');
  assert.throws(() => factBoard('Satélites', { ...page, extract: 'Insuficiente.' }), /resumo/);
});

test('rejects invalid JSON objects and invalid scene actions', () => {
  const valid = fiction('A cidade submersa');
  assert.throws(() => validateBoard(null), /Storyboard/);
  assert.throws(() => fiction('  '), /tema/);
  const first = { ...valid.scenes[0], action: 'invalid' };
  assert.throws(() => validateBoard({ ...valid, scenes: [first, ...valid.scenes.slice(1)] }), /Cena 1/);
  assert.throws(() => validateBoard({ ...valid, scenes: [valid.scenes[0], valid.scenes[0]] }), /ação diferente/);
});

test('allocates contiguous caption frames around the actual audio', () => {
  const scenes = fiction('A cidade submersa').scenes;
  const durations = [.8, 1.81, 2.44, .33, 1.4, 1.7, 1.23, .57, 1, 2.11];
  const timeline = makeTimeline(scenes, durations);
  const cues = timeline.flatMap(scene => scene.cues);
  for (const [index, cue] of cues.entries()) {
    assert.equal(cue.first, index ? cues[index - 1].end : 0);
    assert.ok(cue.voiceEnd < cue.end / 30);
    assert.ok(Math.abs(cue.voiceEnd - cue.voiceStart - durations[index]) < 1e-7);
  }
  assert.throws(() => makeTimeline(scenes, durations.slice(1)), /Quantidade/);
  assert.throws(() => makeTimeline(scenes, durations.fill(0)), /Duração/);
});

test('cinematic storyboard carries authored sets and fills 65 seconds without truncating speech', async () => {
  const { readFile } = await import('node:fs/promises');
  const raw = JSON.parse(await readFile(new URL('./deep-signal.json', import.meta.url)));
  const board = validateBoard(raw);
  assert.equal(board.character.name, 'Íris');
  assert.equal(new Set(board.scenes.map(scene => scene.direction.set)).size, 5);
  const timeline = makeTimeline(board.scenes, Array(20).fill(2.4), 30, board.duration);
  assert.equal(timeline.at(-1).end, 1950);
  assert.ok(timeline.flatMap(scene => scene.cues).every(cue => cue.voiceEnd < cue.end / 30));
  assert.throws(() => makeTimeline(board.scenes, Array(20).fill(4), 30, board.duration), /excede/);
  raw.scenes[0].direction.props[0].scale = 90;
  assert.throws(() => validateBoard(raw), /Direção/);
});
