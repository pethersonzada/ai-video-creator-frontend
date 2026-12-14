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
const variants={
 baseline:{},
 query:{measureGpu:true},
 singlePass:{singlePassCards:true},
 noPreserve:{preserveBuffer:false},
 combined:{singlePassCards:true,preserveBuffer:false}
};
const frames=compiled.shots.flatMap(s=>[s.first,s.first+Math.floor((s.end-s.first)*.53),s.end-1]);
assert.equal(frames.length,24);
const vite=await createServer({server:{host:'127.0.0.1',port:4194,strictPort:true,hmr:false,watch:null}});await vite.listen();
const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const report={boardSha256:hash(raw),profile:'cinema-720',frames,width,height,voiceMs,cases:[]};
const references=new Map();
const median=xs=>[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)];
async function test(mode,round){
 const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
 const row={mode,round,frames:[],compatible:false};
 report.cases.push(row);
 try{
  await page.goto('http://127.0.0.1:4194/atelier/index.html');
  await page.waitForFunction(()=>Boolean(window.Atelier));
  const launch=await page.evaluate(([source,options])=>window.Atelier.create(source,options),[source,{...options,...variants[mode]}]);
  assert.equal(launch.length,1048);
  assert.match(JSON.stringify(launch.identification),/swiftshader/i);
  const attributes=await page.evaluate(()=>{const g=window.atelier.canvas.getContext('webgl2');return {...g.getContextAttributes(),samples:g.getParameter(g.SAMPLES),width:g.drawingBufferWidth,height:g.drawingBufferHeight}});
  row.attributes=attributes;
  assert.equal(attributes.antialias,true);
  assert.equal(attributes.width,width);assert.equal(attributes.height,height);
  const measureGpu=mode==='query';
  for(let i=0;i<4;i++)await page.evaluate(([f,q])=>window.atelier.render(f,{measureGpu:q}),[i,measureGpu]);
  const started=performance.now();
  for(const f of frames){
   const clip=speech.find(s=>f/30>=s.first&&f/30<s.last);
   const mouth=clip?.mouth[Math.floor((f/30-clip.first)*30)]??0;
   const t=performance.now();
   const data=await page.evaluate(([f,m,q])=>window.atelier.render(f,{mouth:m,measureGpu:q}),[f,mouth,measureGpu]);
   const digest=hash(Buffer.from(data.image.split(',')[1],'base64'));
   if(mode==='baseline'&&round===0)references.set(f,digest);
   row.frames.push({frame:f,digest,match:digest===references.get(f),wallMs:performance.now()-t,readbackMs:data.readbackMs,calls:data.calls,triangles:data.triangles});
  }
  row.elapsedMs=performance.now()-started;
  row.medianMs=median(row.frames.map(r=>r.wallMs));
  row.callsMedian=median(row.frames.map(r=>r.calls));
  row.trianglesMedian=median(row.frames.map(r=>r.triangles));
  row.identical=row.frames.every(r=>r.match);
  row.compatible=true;
 }catch(e){row.error=e.name;console.error(mode,e.message);if(mode==='baseline')throw e}
 finally{await page.close();await fs.writeFile(path.join(outputDir,'draw-cost.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(row))}
}
try{
 for(const [round,modes] of [[0,['baseline','query','singlePass','noPreserve','combined']],[1,['combined','noPreserve','singlePass','query','baseline']]])for(const mode of modes)await test(mode,round);
 report.summary=Object.fromEntries(Object.keys(variants).map(mode=>{
  const rows=report.cases.filter(c=>c.mode===mode);
  const base=report.cases.filter(c=>c.mode==='baseline');
  return [mode,{compatible:rows.every(c=>c.compatible),identical:rows.every(c=>c.identical),roundMs:rows.map(c=>c.elapsedMs),roundGain:rows.map(c=>100*(1-c.elapsedMs/base.find(b=>b.round===c.round).elapsedMs)),calls:rows.map(c=>c.callsMedian)}];
 }));
 await fs.writeFile(path.join(outputDir,'draw-cost.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify(report.summary));
}finally{await browser.close();await vite.close()}
