// Diagnostic only. Run in the pinned Atelier checkout, never in the app or production worker.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {atelierFromProduction} from './production.js';
import {compilePlan} from './plan.js';

const [boardFile,outputDir]=process.argv.slice(2).map(x=>path.resolve(x));
const raw=await fs.readFile(boardFile);
const hash=b=>createHash('sha256').update(b).digest('hex');
assert.equal(hash(raw),'49d382afbddfd190203e6ac8fb1610eae57dbaa05c55ce5944e33136385afe83');
await fs.mkdir(outputDir,{recursive:true});
const plan=atelierFromProduction(JSON.parse(raw));
const timed=path.join(outputDir,'timed');
const input=path.join(outputDir,'production.json');
await fs.writeFile(input,JSON.stringify(plan));
const assets=process.env.AVC_TEST_RENDER_ASSETS;
const hashes={
'onnx/model_quantized.onnx':'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478',
'tokenizer.json':'77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34',
'voices/pf_dora.bin':'3da7b5b2d91847ebf5646f57631af6ececae3c29a89cd300f06edf9aa6cfe9ee',
'voices/pm_alex.bin':'0175c753f59c54e7fd5a995bedef0c5ff2fb67e0043dd3dcb2ae74ec2acbeb2a',
'voices/pm_santa.bin':'8b012db3185778afe2e45a62cbad69db73021774fe68dda634bcc748a982eede'
};
for(const [name,digest] of Object.entries(hashes))if(digest)assert.equal(hash(await fs.readFile(path.join(assets,'kokoro',name))),digest);
const startVoice=performance.now();
const voice=spawnSync(process.env.AVC_TEST_RENDER_PYTHON,[path.resolve('../atelier-tools/audio.py'),'--assets',assets,'--out',timed,input],{stdio:'inherit',timeout:180000});
assert.equal(voice.status,0);
const voiceMs=performance.now()-startVoice;
const source=JSON.parse(await fs.readFile(path.join(timed,'production.json'),'utf8'));
const speech=JSON.parse(await fs.readFile(path.join(timed,'production.voice.json'),'utf8'));
const compiled=compilePlan(source);assert.equal(compiled.frames,1048);
const width=720,height=1280,options={architecture:'hybrid',width,height,economy:false,backend:'webgl'};
const args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'];
const vite=await createServer({server:{host:'127.0.0.1',port:4194,strictPort:true,hmr:false,watch:null}});await vite.listen();
const groups=compiled.shots.map(s=>[...new Set([s.first,...Array.from({length:7},(_,i)=>Math.min(s.end-1,s.first+Math.floor((s.end-s.first)*(.15+.10*i))))])]);
const allFrames=groups.flat();
assert.equal(allFrames.length,64);
const report={boardSha256:hash(raw),frames:allFrames,voiceMs,width,height,profile:'cinema-720',cases:[]};
async function host(){
 const [cpu,mem]=await Promise.all([fs.readFile('/proc/stat','utf8'),fs.readFile('/proc/meminfo','utf8')]);
 const ticks=cpu.split('\n')[0].trim().split(/\s+/).slice(1,9).map(Number);
 return {total:ticks.reduce((a,b)=>a+b,0),idle:ticks[3]+ticks[4],availableKiB:Number(mem.match(/^MemAvailable:\s+(\d+)/m)[1])};
}
async function createWorker(){
 const browser=await chromium.launch({args});
 try{
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4194/atelier/index.html');
  await page.waitForFunction(()=>Boolean(window.Atelier));
  const launch=await page.evaluate(([source,options])=>window.Atelier.create(source,options),[source,options]);
  assert.equal(launch.length,1048);
  assert.match(JSON.stringify(launch.identification),/swiftshader/i);
  for(let i=0;i<3;i++)await page.evaluate(i=>window.atelier.render(i,{measureGpu:false}),i);
  return {browser,page,errors,identification:launch.identification};
 }catch(e){await browser.close();throw e}
}
let reference=null;
async function test(count,round){
 const started=performance.now(),workers=[];
 let sampler, sampling=[];
 try{
  for(const w of await Promise.allSettled(Array.from({length:count},()=>createWorker()))){
    if(w.status==='fulfilled')workers.push(w.value);
    else console.error(w.reason);
  }
  assert.equal(workers.length,count);
  const prepared=performance.now();
  const startCpu=await host();
  sampling.push(startCpu);
  sampler=setInterval(()=>{host().then(v=>sampling.push(v)).catch(()=>{})},1000);
  const result=await Promise.all(workers.map(async(w,index)=>{
   const rows=[];
   // Preserve each cut's first frame and every sampled frame in order.
   for(const [shot,frames] of groups.entries())if(shot%count===index){
    for(const frame of frames){
     const clip=speech.find(s=>frame/30>=s.first&&frame/30<s.last);
     const mouth=clip?.mouth[Math.floor((frame/30-clip.first)*30)]??0;
     const t=performance.now();
     const data=await w.page.evaluate(([f,m])=>window.atelier.render(f,{mouth:m,measureGpu:false}),[frame,mouth]);
     const bytes=Buffer.from(data.image.split(',')[1],'base64');
     rows.push({frame,shot,worker:index,digest:hash(bytes),elapsedMs:performance.now()-t,readbackMs:data.readbackMs});
    }
   }
   assert.deepEqual(w.errors,[]);
   return rows;
  }));
  const last=await host(),elapsedMs=performance.now()-prepared;
  const rows=result.flat().sort((a,b)=>a.frame-b.frame);
  assert.deepEqual(rows.map(r=>r.frame),[...allFrames].sort((a,b)=>a-b));
  if(reference===null)reference=rows.map(r=>r.digest);
  const mismatches=rows.filter((r,i)=>r.digest!==reference[i]).map(r=>r.frame);
  const entry={count,round,frames:rows.length,preparationMs:prepared-started,elapsedMs,wallMsPerFrame:elapsedMs/rows.length,
   hostCpuBusyPercent:100*(1-(last.idle-startCpu.idle)/(last.total-startCpu.total)),
   minHostAvailableKiB:Math.min(last.availableKiB,...sampling.map(s=>s.availableKiB)),mismatches,rows};
  report.cases.push(entry);console.log(JSON.stringify(entry));
  // Save incremental result even if exact equivalence fails.
  await fs.writeFile(path.join(outputDir,'throughput.json'),JSON.stringify(report,null,2));
  assert.deepEqual(mismatches,[]);
 }finally{clearInterval(sampler);await Promise.all(workers.map(w=>w.browser.close()))}
}
try{
 for(const [round,counts] of [[0,[1,2]],[1,[2,1]]])for(const count of counts)await test(count,round);
 const a=report.cases.filter(r=>r.count===1),b=report.cases.filter(r=>r.count===2);
 report.speedupPercent=100*(1-b.reduce((s,r)=>s+r.elapsedMs,0)/a.reduce((s,r)=>s+r.elapsedMs,0));
 report.perRoundSpeedup=a.map(x=>100*(1-b.find(y=>y.round===x.round).elapsedMs/x.elapsedMs));
 await fs.writeFile(path.join(outputDir,'throughput.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({speedupPercent:report.speedupPercent,perRoundSpeedup:report.perRoundSpeedup}));
}finally{await vite.close()}
