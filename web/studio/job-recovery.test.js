import test from 'node:test';
import assert from 'node:assert/strict';
import {waitJob,createJobTracker,cancelJobFromUser} from './job-recovery.js';
import {createAccountClient} from './account.js';
const opt={pollMs:1,maxWaitMs:1000,maxPollFailures:2};
const key='12345678-1234-1234-1234-123456789abc';
const queue={id:'job-1',status:'queued'}, done={...queue,status:'succeeded'};
test('ambiguous create retains idempotency key and looks up instead of resubmitting',async()=>{
  const paths=[];let first=true;const tracker=createJobTracker({keyFactory:()=>key});
  const api=async(p,b,o)=>{paths.push(p);if(first){first=false;assert.equal(o.idempotencyKey,key);throw new TypeError('offline');}return done;};
  await assert.rejects(tracker.run(api,{x:1},()=>{},undefined,opt),e=>e.recoverable&&e.ambiguous);
  assert.equal(await tracker.run(api,{x:1},()=>{},undefined,opt),done);
  assert.deepEqual(paths,['/api/jobs','/api/jobs/by-idempotency/'+key]);
});
test('poll outage leaves job running and resumes by ID',async()=>{
  const paths=[];const tracker=createJobTracker({keyFactory:()=>key});let off=true;
  const api=async p=>{paths.push(p);if(p==='/api/jobs')return queue;if(off)throw new TypeError('offline');return done;};
  await assert.rejects(tracker.run(api,{},()=>{},undefined,opt),e=>e.recoverable&&e.jobId===queue.id);
  off=false;assert.equal(await tracker.run(api,{},()=>{},undefined,opt),done);
  assert.equal(paths.filter(p=>p==='/api/jobs').length,1);assert.ok(!paths.some(p=>p.endsWith('/cancel')));
});
test('only explicit cancellation sends cancellation mutation',async()=>{
  for(const explicit of [false,true]){
    const paths=[],controller=new AbortController();
    await assert.rejects(waitJob(async p=>{paths.push(p);if(p==='/api/jobs'){if(explicit)cancelJobFromUser(controller);else controller.abort();return queue;}return {...queue,status:'cancelled'};},{},()=>{},controller.signal,opt));
    assert.deepEqual(paths,explicit?['/api/jobs','/api/jobs/job-1/cancel']:['/api/jobs']);
  }
});
test('cleared tracker cannot access subsequent session or deliver status',async()=>{
  const tracker=createJobTracker({keyFactory:()=>key});let release;const paths=[];
  const result=tracker.run(async p=>{paths.push(p);return new Promise(r=>release=r);},{},()=>assert.fail('stale status'),undefined,opt);
  tracker.clear();release(queue);
  await assert.rejects(result);assert.deepEqual(paths,['/api/jobs']);
});
test('preaborted request does not consume key or submit',async()=>{
  let keys=0;const tracker=createJobTracker({keyFactory:()=>{keys++;return key;}});const c=new AbortController();c.abort();
  await assert.rejects(tracker.run(()=>assert.fail('network'),{},()=>{},c.signal,opt));assert.equal(keys,0);
});
test('account attaches UUID only to authenticated job creation',async()=>{
  let calls=0;const client=createAccountClient('https://example.invalid',async(u,o)=>{calls++;assert.equal(o.headers['Idempotency-Key'],key);return {ok:true,json:async()=>done};});
  client.accept({token:'session'});
  assert.equal(await client.api('/api/production/jobs',{},true,{idempotencyKey:key}),done);
  await assert.rejects(client.api('/api/auth/status',undefined,true,{idempotencyKey:key}));
  await assert.rejects(client.api('/api/jobs',{},false,{idempotencyKey:key}));
  assert.equal(calls,1);
});
