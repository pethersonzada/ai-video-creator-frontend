import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {validateBoard} from './story.js';
import {planSpeech, validateVoiceDirection, vocalPhrases} from './voice-plan.js';
import {analyseSpeech,timedMouthAt} from './cinema-visemes.js';
import {makeTimeline} from './timeline.js';
import {subtitles} from './subtitles.js';
import {footfallFractions,strideAt,actingBeat} from './cinema-acting.js';
import {exposeDurations} from './voice-duration-onnx.js';
const source=JSON.parse(await fs.readFile(new URL('./cinema-o-aviso-voice.json',import.meta.url)));

test('V2 assigns identities before speech synthesis and preserves radio speaker',()=>{
  const plan=planSpeech(validateBoard(source),'auto');
  assert.equal(plan.length,11);
  assert.deepEqual([...new Set(plan.map(line=>line.voiceId))],['pm_santa','pf_dora','pm_alex']);
  assert.equal(plan[1].voiceId,plan[9].voiceId);
  assert.equal(plan[1].text,plan[9].text);
  assert.equal(plan[2].silence,1.1);
  assert.ok(planSpeech(validateBoard(source),'pt_BR-faber-medium').every(line=>line.voiceId==='pt_BR-faber-medium'));
  assert.throws(()=>validateVoiceDirection({pace:1.7}),/inválida/);
  assert.throws(()=>validateVoiceDirection({spoken:'<script>'}),/inválida/);
  assert.throws(()=>validateBoard({...source,narratorVoice:'external'}),/voz do narrador/);
});

test('Punctuation creates sentence breaks without splitting a clock time or abbreviation',()=>{
  assert.deepEqual(vocalPhrases('Dra. Joana chegou às 3h45. A luz apagou!',250),
    ['Doutora Joana chegou às 3 horas e 45.','A luz apagou!']);
  assert.deepEqual(vocalPhrases('Joana? Agora!',0),['Joana? Agora!']);
});

test('Natural duration preserves speech and silence without captioning silent shots',()=>{
  const b=validateBoard(source);
  const durations=b.scenes.flatMap(s=>s.shots.map(q=>q.silence||2.8));
  const track=makeTimeline(b.scenes,durations,30,20,{extend:true});
  const expected=durations.reduce((sum,d)=>sum+Math.ceil((.34+d)*30),0);
  assert.equal(track.at(-1).end,expected);
  assert.equal(subtitles(track).match(/-->/g).length,8);
  assert.throws(()=>makeTimeline(b.scenes,durations,30,20),/excede/);
});

test('A bilabial closes under nonzero PCM and silent gaps remain silent',()=>{
  const data=new Float32Array(24000).map((_,i)=>Math.sin(i/23)*.4);
  const map={acoustic:analyseSpeech(data,24000,30),timing:[
    {symbol:'a',start:.1,end:.25},{symbol:'m',start:.25,end:.4},
    {symbol:'u',start:.4,end:.6},{symbol:'v',start:.7,end:.8},
  ]};
  assert.equal(timedMouthAt(map,.30).open,0);
  assert.equal(timedMouthAt(map,.30).seal,1);
  assert.ok(timedMouthAt(map,.20).open>.65);
  assert.ok(timedMouthAt(map,.53).round>.9);
  assert.ok(timedMouthAt(map,.75).teeth>.6);
  assert.equal(timedMouthAt(map,.65),null);
});

test('Foley is scheduled from the stance transitions of the actual gait',()=>{
  const track={position:[[0,[0,0,0]],[.4,[.5,0,0]],[1,[.5,0,1.1]]],pose:'walk'};
  const steps=footfallFractions(track);
  assert.equal(steps.length,3);
  steps.forEach((u,i)=>assert.ok(Math.abs(strideAt(track.position,u,'walk').distance-(i+1)*.46)<.001));
  assert.equal(footfallFractions({...track,pose:'listen'}).length,0);
  assert.ok(actingBeat(.15,'flinch').anticipation>.9);
  assert.ok(actingBeat(.48,'flinch').action>.8);
  assert.deepEqual(actingBeat(1,'flinch'),{anticipation:0,action:0,settle:0});
});

test('ONNX patch adds an output only to its GraphProto and preserves surrounding fields',()=>{
  const original=Uint8Array.of(8,8,58,3,10,1,0,64,1);
  const patched=exposeDurations(original);
  assert.deepEqual(Array.from(patched.slice(0,7)),[8,8,58,49,10,1,0]);
  assert.equal(patched[7],98);
  assert.deepEqual(Array.from(patched.slice(-2)),[64,1]);
  assert.throws(()=>exposeDurations(Uint8Array.of(58,120,0)),/inválido/);
});
