import test from 'node:test';
import assert from 'node:assert/strict';
import {compileAI,waitJob} from './multi.js';
import {validateBoard} from './story.js';
const result={duration:75,board:{title:'Encontro',beats:['ring','answer','listen','door','meet','greet'].map((action,i)=>({action,narration:'Acontecimento narrado '+i,mood:'worry',camera:'wide'}))}};
test('generated beats compile to existing directed motor',()=>{
 const board=compileAI(result);assert.equal(board.duration,75);assert.equal(board.scenes.flatMap(s=>s.blocking).length,6);
 assert.equal(board.scenes[0].blocking[0].cast[0].mood,'worry');assert.deepEqual(validateBoard(board),board);
 assert.throws(()=>compileAI({...result,board:{...result.board,beats:[{action:'unknown'}]}}));
});
test('job cancellation persists after submission',async()=>{
 const c=new AbortController(),calls=[];
 const api=async(path,data)=>{calls.push(path);if(path==='/api/jobs'){c.abort();return{id:'test-job',status:'queued'}}return{}};
 await assert.rejects(waitJob(api,{},()=>{},c.signal));
 assert.deepEqual(calls,['/api/jobs','/api/jobs/test-job/cancel']);
});
