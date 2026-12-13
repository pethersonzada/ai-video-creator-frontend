import test from 'node:test';
import assert from 'node:assert/strict';
import {characterFor,cinemaProfile,EXTERIORS,faceAt} from './cinema-director.js';
import {assisted,phonePilot} from './assisted.js';
import {compileAI} from './multi.js';
import {validateBoard} from './story.js';
test('five cinema environments are real validated blocking stages',()=>{
 for(const [world,stage] of Object.entries(EXTERIORS)){
  const board=assisted('Um sinal misterioso','[react] A luz se acendeu.\n[walk] O explorador seguiu a trilha.\n[meet] Encontrou alguém.',{world,cinema:true,duration:45}).board;
  assert.equal(board.world,world);assert.ok(board.scenes.flatMap(s=>s.blocking).every(b=>b.stage===stage));assert.deepEqual(validateBoard(board),board);
 }
});
test('AI uses selected or inferred world and preserves actual narration',()=>{
 const result={duration:45,board:{title:'O enigma de Marte',beats:['react','walk','run','meet','greet','react'].map((action,i)=>({action,narration:'Acontecimento narrado '+i,mood:'focus',camera:'medium'}))}};
 const b=compileAI(result);assert.equal(b.world,'space');assert.equal(b.scenes[0].blocking[0].stage,'lunar-ridge');assert.equal(b.scenes[0].lines[0],'Acontecimento narrado 0');
 assert.equal(compileAI(result,{world:'forest'}).world,'forest');
});
test('existing pilot retains original blocking and prop interactions',()=>{
 const b=phonePilot();assert.equal(b.world,'city');assert.equal(b.scenes[0].blocking[0].stage,'room');assert.equal(b.scenes.flatMap(s=>s.blocking).length,11);
});
test('deterministic character identities, lighting and facial motion',()=>{
 assert.deepEqual(characterFor('forest','O segredo'),characterFor('forest','O segredo'));
 assert.notDeepEqual(cinemaProfile('space','lunar-ridge'),cinemaProfile('forest','forest-path'));
 assert.deepEqual(faceAt('fear',2.4),faceAt('fear',2.4));assert.ok(faceAt('fear',3.83).eye<.2);
 assert.notDeepEqual(faceAt('fear',1),faceAt('relief',1));
});
