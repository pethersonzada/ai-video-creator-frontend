import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {compilePlan,beat,armIK,locate} from './plan.js';

const source=JSON.parse(await fs.readFile(new URL('./sample.json',import.meta.url)));
test('plans use frame-exact cuts and original catalogue',()=>{
  const compiled=compilePlan(source);
  assert.equal(compiled.frames,211);
  assert.equal(compiled.shots[1].first,compiled.shots[0].end);
  assert.throws(()=>compilePlan({...source,shots:[{...source.shots[0],focus:'javascript:run'}]}),/inválido/);
  assert.throws(()=>compilePlan({...source,shots:[{...source.shots[0],speaker:'someone'}]}),/inválido/);
});
test('inverse kinematics preserves limb lengths and reports a bad contact',()=>{
  const r=armIK([0,0],[.50,-.10],.38,.37,-1);
  assert.ok(Math.abs(Math.hypot(...r.elbow)-.38)<1e-9);
  assert.ok(Math.abs(Math.hypot(r.end[0]-r.elbow[0],r.end[1]-r.elbow[1])-.37)<1e-9);
  assert.equal(r.miss,0);
  assert.ok(armIK([0,0],[2,0],.38,.37,-1).miss>1);
});
test('movement has anticipation, impulse and follow-through with exact endpoints',()=>{
  assert.ok(beat(.22,'startle').anticipate>.65);
  assert.ok(beat(.51,'startle').action>.9);
  assert.ok(beat(.69,'startle').recoil>.8);
  const track={at:[-1,0,3],to:[2,0,0]};
  assert.deepEqual(locate(track,0),track.at);
  assert.deepEqual(locate(track,1),track.to);
});

test('Cinema shots and isolated episode edits map to persistent drawn profiles',async()=>{
  const {atelierFromProduction}=await import('./production.js');
  const cast=[{id:'ana',name:'Ana',suit:'#575382',voiceId:'pf_dora'}];
  const board={title:'Teste',world:'forest',cast,scenes:[{shots:[
    {line:'Olhe esta luz.',speaker:'ana',actors:[{id:'ana',at:[0,0,0]}],props:[{id:'radio',at:[.4,1,0]}],camera:{format:'detail',subject:'radio'}},
    {line:'Continuou.',actors:[{id:'ana'}]},
  ]}]};
  const manifest={cast,episodes:[{id:'a',board},{id:'b',board}]};
  const a=atelierFromProduction(manifest,{episodeId:'a'});
  const b=atelierFromProduction(manifest,{episodeId:'b'});
  assert.deepEqual(a,b);
  assert.equal(a.shots[0].focus,'lantern');
  assert.equal(a.shots[0].voiceId,'pf_dora');
  assert.deepEqual(a.shots[1].cast[0].at,[0,0,0]);
});

test('authenticated job results are accepted only after direction succeeds',async()=>{
  const {atelierFromProduction}=await import('./production.js');
  const board={title:'A luz',version:2,world:'forest',cast:[{id:'ana',voiceId:'pf_dora'}],
    scenes:[{shots:[{line:'Uma luz surgiu.',actors:[{id:'ana',at:[0,0,0]}]}]}]};
  const result={operation:'episode',production:board};
  assert.deepEqual(atelierFromProduction({status:'succeeded',result}),atelierFromProduction(board));
  assert.throws(()=>atelierFromProduction({status:'running',result}),/não concluída/);
  assert.throws(()=>atelierFromProduction({operation:'outline',production:board}),/direção/);
});

test('production camera and lighting direction survives compilation',async()=>{
  const {atelierFromProduction}=await import('./production.js');
  const board={title:'Luz de alerta',world:'lab',cast:[{id:'ana',voiceId:'pf_dora'}],
    scenes:[{stage:'relay-control',shots:[{line:'A luz caiu.',speaker:'ana',
      light:'work',lightTo:'blackout',lightAt:.5,actors:[{id:'ana',at:[0,0,0]}],
      camera:{format:'close',subject:'ana',side:-.4,push:-.15,ensemble:false}}]}]};
  const source=atelierFromProduction(board);
  const shot=compilePlan(source).shots[0];
  assert.equal(shot.light,'work');
  assert.equal(shot.lightTo,'blackout');
  assert.equal(shot.lightAt,.5);
  assert.equal(shot.cameraSide,-.4);
  assert.equal(shot.cameraPush,-.15);
  assert.throws(()=>compilePlan({...source,shots:[{...source.shots[0],lightAt:2}]}),/inválido/);
  assert.throws(()=>compilePlan({...source,shots:[{...source.shots[0],cameraSide:1.1}]}),/inválido/);
});

test('device timing respects narration and requested length',async()=>{
  const {timeDevicePlan}=await import('./device-timing.js');
  const {atelierFromProduction}=await import('./production.js');
  const plan=atelierFromProduction({title:'Duração',duration:30,world:'lab',cast:[{id:'ana'}],scenes:[{shots:Array.from({length:3},()=>({line:'Uma luz surgiu.',actors:[{id:'ana',at:[0,0,0]}]}))}]});
  assert.equal(compilePlan(timeDevicePlan(plan,[3,4,5],30)).frames,900);
  assert.throws(()=>timeDevicePlan(plan,[15,4,5],30),/longa/);
});
