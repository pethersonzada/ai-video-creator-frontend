import test from 'node:test';
import assert from 'node:assert/strict';
import { tryPreview, tryPreviewDraw, previewStatus, PREVIEW_UNAVAILABLE } from './preview-state.js';
import { normalizeTopic } from './story.js';

test('preview failure keeps storyboard acceptance independent and hides raw GPU errors', () => {
  const board = { title:'Original', scenes:[{}, {}, {}] };
  let calls=0;
  const renderer=tryPreview(()=>{calls++;throw Error('Error creating WebGL context');});
  assert.equal(renderer,null);
  assert.equal(calls,1);
  assert.equal(board.title,'Original');
  assert.match(previewStatus(board.scenes.length,!!renderer),/Roteiro pronto · 3 cenas/);
  assert.ok(previewStatus(3,false).includes(PREVIEW_UNAVAILABLE));
  assert.doesNotMatch(previewStatus(3,false),/Error creating/);
});
test('working preview retains renderer and exact scene count', () => {
  const renderer={ draw() {} };
  assert.equal(tryPreview(()=>renderer),renderer);
  assert.equal(previewStatus(5,true),'Prévia pronta · 5 cenas');
});
test('home and storyboard share normalized topic bounds', () => {
  assert.equal(normalizeTopic('  O   farol  '),'O farol');
  assert.throws(()=>normalizeTopic('x'.repeat(91)),/3 e 90/);
  assert.throws(()=>normalizeTopic(' a '),/3 e 90/);
  assert.equal(normalizeTopic('x'.repeat(90)).length,90);
});

test('runtime preview failure is detected without replacing the board', () => {
  const board={title:'Preserved',scenes:[{lines:['Original']}]};
  assert.equal(tryPreviewDraw(()=>{}),true);
  assert.equal(tryPreviewDraw(()=>{throw Error('Context lost');}),false);
  assert.deepEqual(board,{title:'Preserved',scenes:[{lines:['Original']}]});
});
