import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sample, timedSounds } from './blocking.js';
import { validateBoard } from './story.js';
import { makeTimeline } from './timeline.js';

function fixture() {
  return JSON.parse(readFileSync(new URL('./deep-signal.json', import.meta.url)));
}

test('samples deterministic scalar/vector keys and holds channel endpoints', () => {
  const path = [[0, [0, 4, 8]], [.5, [2, 2, 2]], [1, [4, 0, 0]]];
  assert.deepEqual(sample(path, .75), [3, 1, 1]);
  assert.deepEqual(sample(path, -1), [0, 4, 8]);
  assert.deepEqual(sample(path, 2), [4, 0, 0]);
  assert.equal(sample([[0, 0], [1, 1]], .25), .15625);
});

test('covers each narration cue with a distinct visual event and validates cast and camera', () => {
  const source = fixture();
  const board = validateBoard(source);
  const beats = board.scenes.flatMap(scene => scene.blocking);
  assert.equal(beats.length, board.scenes.flatMap(scene => scene.lines).length);
  assert.equal(new Set(beats.map(beat => beat.id)).size, 20);
  assert.ok(beats.every(beat => beat.camera.position.length > 0 && beat.action.length > 25));
  source.scenes[0].blocking.pop();
  assert.throws(() => validateBoard(source), /acontecimento visual por fala/);
  const missing = fixture();
  delete missing.scenes[0].blocking;
  assert.throws(() => validateBoard(missing), /cobertura integral/);
  const malformed = fixture();
  malformed.scenes[0].blocking[0].props = { id: 'beacon' };
  assert.throws(() => validateBoard(malformed), /coreografia inválida/);
});

test('places metal sounds on three contact keys and the switch sound during depression', () => {
  const board = validateBoard(fixture());
  const timeline = makeTimeline(board.scenes, Array(20).fill(2.32), 30, board.duration);
  assert.equal(timeline.at(-1).end, 1950);
  const cues = timeline.flatMap(scene => scene.cues);
  const strike = cues.find(cue => cue.blocking.id === 'three-knocks');
  const hand = strike.blocking.cast[0].right.position;
  const sounds = timedSounds(timeline);
  assert.equal(sounds.filter(event => event.sound === 'knock').length, 3);
  for (const event of strike.blocking.events) {
    assert.deepEqual(sample(hand, event.at), event.position);
    assert.ok(sounds.some(sound => sound.frame === strike.first +
      Math.round((strike.end - strike.first) * event.at) && sound.sound === 'knock'));
    assert.notDeepEqual(sample(hand, event.at - .075), event.position);
  }
  const button = cues.find(cue => cue.blocking.id === 'finger-press').blocking;
  const press = button.events.find(event => event.sound === 'click');
  assert.ok(sample(button.button, press.at) > .75);
  assert.equal(sample(button.button, .02), 0);
});

test('stages a full rescue arc, a moving second actor, and an ordered city response', () => {
  const beats = validateBoard(fixture()).scenes.flatMap(scene => scene.blocking);
  const get = id => beats.find(beat => beat.id === id);
  const buoy = get('buoy-flight').props.find(prop => prop.id === 'buoy');
  assert.ok(sample(buoy.position,.55)[1] > sample(buoy.position,.35)[1]);
  assert.ok(sample(buoy.position,.90)[1] < sample(buoy.position,.55)[1]);
  const rescue = get('rescue-pull');
  assert.deepEqual(rescue.cast.map(track => track.id), ['iris', 'brother']);
  assert.ok(rescue.cast.every(track => sample(track.position, .95)[2] > sample(track.position, .05)[2]));
  assert.ok(sample(get('city-wakes').power, .8) > sample(get('city-wakes').power, .2));
  assert.equal(sample(get('last-light').power, .95), 0);
});
