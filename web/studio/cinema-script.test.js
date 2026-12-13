import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {validateBoard} from './story.js';
import {compileAI} from './multi.js';
import {makeTimeline} from './timeline.js';
import {subtitles} from './subtitles.js';
import {analyseSpeech,mouthAt} from './cinema-visemes.js';

const fresh=()=>JSON.parse(readFileSync(new URL('./cinema-o-aviso.json',import.meta.url)));
const beats=board=>board.scenes.flatMap(scene=>scene.blocking);

test('version 2 compiles every shot identically through import and the AI entry points',()=>{
  const source=fresh();
  const compiled=validateBoard(source);
  const check=spawnSync(process.execPath,[new URL('./check-board.js',import.meta.url).pathname],{input:JSON.stringify(source),encoding:'utf8'});
  assert.equal(check.status,0,check.stdout+check.stderr);
  const serialized=JSON.parse(JSON.stringify(compiled));
  assert.deepEqual(JSON.parse(check.stdout),serialized);
  serialized.scenes[0].blocking[0].camera.lens=0;
  serialized.scenes[0].blocking[0].cast=[];
  assert.deepEqual(validateBoard(serialized),compiled);
  assert.deepEqual(compileAI({board:source}),compiled);
  assert.equal(beats(compiled).length,8);
  assert.equal(new Set(beats(compiled).map(beat=>beat.stage)).size,2);
});

test('up to four persistent identities use their own marks and only registered targets',()=>{
  const source=fresh();
  const template=source.cast[0];
  source.cast.push({...template,id:'guia',name:'Guia'},{...template,id:'visitante',name:'Visitante'});
  const shot=source.scenes[0].shots[0];
  for(const [id,x] of [['guia',.41],['visitante',.81]])shot.actors.push({id,at:[x,0,-.5],pose:'listen',mood:'worry',look:'joana'});
  const board=validateBoard(source);
  assert.equal(board.cast.length,4);
  assert.equal(beats(board)[0].cast.length,4);
  assert.deepEqual(beats(board)[1].cast[1].position[0][1],beats(board)[0].cast[1].position.at(-1)[1]);
  shot.actors[1].look='nao-cadastrado';
  assert.throws(()=>validateBoard(source),/olhar/);
});

test('bounds, off-screen voices and physical contact reject unsupported values',()=>{
  const testMutation=(mutate,match)=>{
    const s=fresh(); mutate(s); assert.throws(()=>validateBoard(s),match);
  };
  testMutation(s=>s.version=3,/Versão/);
  testMutation(s=>s.cast[0].id='constructor',/direção do olhar|elenco|atuação/);
  testMutation(s=>s.cast.push(s.cast[0]),/repetidas/);
  testMutation(s=>s.scenes[0].shots[0].camera.offset=[0,0,0],/posição da câmera/);
  testMutation(s=>s.scenes[0].shots[0].actors[0].yaw=Infinity,/atuação/);
  testMutation(s=>s.scenes[0].shots[1].props[0].id='beacon',/fonte da voz/);
  testMutation(s=>s.scenes[0].shots[1].speaker='invasor',/locutor/);
  testMutation(s=>s.scenes[1].shots[1].actors[1].right.during=[.8,.3],/contato/);
  const source=fresh();
  source.scenes[0].shots[1].actors=source.scenes[0].shots[1].actors.filter(actor=>actor.id!=='joana');
  source.scenes[0].shots[2].actors[0].at=[-.53,0,1.03];
  assert.equal(beats(validateBoard(source))[1].speaker,'joana');
});

test('PCM controls both articulation and silence; speaker identity survives subtitle timing',()=>{
  const hz=12000,samples=new Float32Array(hz);
  for(let i=hz/4;i<hz*3/4;i++)samples[i]=.33*Math.sin(2*Math.PI*230*i/hz);
  const map=analyseSpeech(samples,hz,30);
  assert.equal(mouthAt(map,-.01),null);
  assert.equal(mouthAt(map,1),null);
  assert.equal(mouthAt(map,.05).open,0);
  assert.ok(mouthAt(map,.5).open>.60);
  const board=validateBoard(fresh());
  const timeline=makeTimeline(board.scenes,beats(board).map(()=>.9),30,36);
  const cue=timeline[0].cues[1];
  cue.speakerName='Joana';
  assert.equal(cue.speaker,'joana');
  assert.match(subtitles(timeline),/Joana \(rádio\) — Anselmo/);
  assert.equal(timeline.at(-1).end,1080);
});
