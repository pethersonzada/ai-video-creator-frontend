import test from 'node:test';
import assert from 'node:assert/strict';
import {waitJob,cancelJob} from './job-wait.js';
const id='fixture-job';
const job=status=>({id,status});
const instant={sleep:async()=>{}};
function fixture(responses){
  const calls=[];
  return {calls,api:async(path,body)=>{
    calls.push({path,body});
    if(!responses.length)throw Error('unexpected request');
    const next=responses.shift();
    if(next instanceof Error)throw next;
    return typeof next==='function'?next():next;
  }};
}
test('transient polling failures retry GET without duplicate submit or cancellation',async()=>{
  const f=fixture([job('queued'),new TypeError('offline'),Object.assign(new Error('timeout'),{name:'TimeoutError'}),job('succeeded')]);
  assert.equal((await waitJob(f.api,{},()=>{},undefined,'/api/jobs',instant)).status,'succeeded');
  assert.deepEqual(f.calls.map(c=>c.path),['/api/jobs','/api/jobs/'+id,'/api/jobs/'+id,'/api/jobs/'+id]);
});
test('polling failure leaves remote job recoverable',async()=>{
  const f=fixture([job('running'),new TypeError('offline'),new TypeError('offline'),new TypeError('offline')]);
  await assert.rejects(waitJob(f.api,{},()=>{},undefined,'/api/jobs',instant),/Minhas tarefas/);
  assert.ok(f.calls.every(c=>!c.path.endsWith('/cancel')));
  assert.equal(f.calls.length,4);
});
test('session reset detaches without remote cancellation',async()=>{
  const c=new AbortController(),f=fixture([job('running')]);
  await assert.rejects(waitJob(f.api,{},()=>{},c.signal,'/api/jobs',{sleep:async()=>c.abort()}),/Minhas tarefas/);
  assert.equal(f.calls.length,1);
});
test('user cancellation submits a single remote cancel',async()=>{
  const c=new AbortController(),f=fixture([job('running'),{status:'cancel_requested'}]);
  await assert.rejects(waitJob(f.api,{},()=>{},c.signal,'/api/jobs',{sleep:async()=>cancelJob(c)}),/Cancelamento solicitado pelo usuário/);
  assert.equal(f.calls.at(-1).path,'/api/jobs/'+id+'/cancel');
  assert.equal(f.calls.length,2);
});
test('uncertain cancellation does not claim success',async()=>{
  const c=new AbortController(),f=fixture([job('running'),new TypeError('offline')]);
  await assert.rejects(waitJob(f.api,{},()=>{},c.signal,'/api/jobs',{sleep:async()=>cancelJob(c)}),/Cancelamento não confirmado/);
  assert.equal(f.calls.length,2);
});
test('uncertain submission is never retried',async()=>{
  const f=fixture([new TypeError('offline')]);
  await assert.rejects(waitJob(f.api,{},()=>{},undefined,'/api/jobs',instant),/Não foi possível confirmar o envio/);
  assert.equal(f.calls.length,1);
});
test('local observation deadline does not cancel the server',async()=>{
  const f=fixture([job('running')]);let t=0;
  await assert.rejects(waitJob(f.api,{},()=>{},undefined,'/api/jobs',{now:()=>t++,limit:1}),/Minhas tarefas/);
  assert.equal(f.calls.length,1);
});
test('server failure is reported and never cancelled again',async()=>{
  const f=fixture([{...job('failed'),errorCode:'segment_timeout'}]);
  await assert.rejects(waitJob(f.api,{},()=>{},undefined,'/api/jobs',instant),/segment_timeout/);
  assert.equal(f.calls.length,1);
});
