import test from 'node:test';
import assert from 'node:assert/strict';
import {waitJob,jobErrorMessage} from './multi.js';
const opt={pollMs:1,maxWaitMs:1000,maxPollFailures:3};
const queue={id:'test-job-1',status:'queued'};
test('network failure recovers without a second POST or cancel',async()=>{
  const paths=[];let polls=0;
  const api=async(p,b)=>{paths.push([p,b]);if(p==='/api/jobs')return queue;if(++polls===1)throw new TypeError('network');return {...queue,status:'succeeded'};};
  assert.equal((await waitJob(api,{},()=>{},undefined,opt)).status,'succeeded');
  assert.deepEqual(paths.map(p=>p[0]),['/api/jobs','/api/jobs/test-job-1','/api/jobs/test-job-1']);
});
test('persistent outage preserves server task and enables reattachment',async()=>{
  const paths=[];
  await assert.rejects(waitJob(async p=>{paths.push(p);if(p==='/api/jobs')return queue;throw new TypeError('network');},{},()=>{},undefined,opt),e=>e.recoverable&&e.jobId===queue.id);
  assert.ok(!paths.some(p=>p.endsWith('/cancel')));
  const reattached=[];
  const result=await waitJob(async p=>{reattached.push(p);return {...queue,status:'succeeded'};},{},()=>{},undefined,{...opt,resumeId:queue.id});
  assert.equal(result.status,'succeeded');assert.deepEqual(reattached,['/api/jobs/test-job-1']);
});
test('ambiguous submission failure is never retried',async()=>{
  const paths=[];
  await assert.rejects(waitJob(async p=>{paths.push(p);throw new TypeError('network');},{},()=>{},undefined,opt),/histórico/);
  assert.deepEqual(paths,['/api/jobs']);
});
test('explicit abort requests cancellation only once and reports actual status',async()=>{
  const a=new AbortController(),paths=[];
  await assert.rejects(waitJob(async p=>{paths.push(p);if(p==='/api/jobs'){a.abort();return queue;}return {...queue,status:'cancel_requested'};},{},()=>{},a.signal,opt),e=>e.jobWait&&e.recoverable&&/solicitado/.test(e.message));
  assert.deepEqual(paths,['/api/jobs','/api/jobs/test-job-1/cancel']);
});
test('deadline does not cancel and unknown provider code is sanitized',async()=>{
  const paths=[];
  await assert.rejects(waitJob(async p=>{paths.push(p);return queue;},{},()=>{},undefined,{...opt,maxWaitMs:5}),e=>e.recoverable);
  assert.ok(!paths.some(p=>p.endsWith('/cancel')));
  assert.match(jobErrorMessage('rate_limit'),/Limite/);
  assert.doesNotMatch(jobErrorMessage('credential-secret-fixture'),/credential/);
});
