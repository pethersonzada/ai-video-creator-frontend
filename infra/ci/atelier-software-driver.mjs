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
const common=['--disable-dev-shm-usage','--ozone-platform=x11','--use-gl=angle'];
const drivers={
 baseline:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
 'mesa-llvmpipe':['--use-angle=gl']
};
const vite=await createServer({server:{host:'127.0.0.1',port:4194,strictPort:true,hmr:false,watch:null}});await vite.listen();
const frames=compiled.shots.flatMap(s=>[s.first+Math.floor((s.end-s.first)*.19),s.first+Math.floor((s.end-s.first)*.71)]);
const report={boardSha256:hash(raw),frames,width,height,profile:'cinema-720',voiceMs,cases:{}};
let reference=new Map(),baselineContext=null;
const median=xs=>{const s=[...xs].sort((a,b)=>a-b);return s[Math.floor(s.length/2)]??null};
async function test(mode,round){
 const result={mode,round,compatible:false,rows:[]};(report.cases[mode]??=[]).push(result);
 let browser;
 try{
  browser=await chromium.launch({headless:false,args:[...common,...drivers[mode]],env:{...process.env,LIBGL_ALWAYS_SOFTWARE:'1',GALLIUM_DRIVER:'llvmpipe'}});
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4194/atelier/index.html');
  await page.waitForFunction(()=>Boolean(window.Atelier));
  const launch=await page.evaluate(([source,options])=>window.Atelier.create(source,options),[source,options]);
  assert.equal(launch.length,1048);
  const context=await page.evaluate(()=>{
    const gl=window.atelier.canvas.getContext('webgl2'),a=gl.getContextAttributes();
    return {antialias:a.antialias,alpha:a.alpha,preserveDrawingBuffer:a.preserveDrawingBuffer,samples:gl.getParameter(gl.SAMPLES),width:gl.drawingBufferWidth,height:gl.drawingBufferHeight};
  });
  result.identification=launch.identification;result.context=context;
  const id=JSON.stringify(launch.identification);
  assert.match(id,mode==='baseline'?/swiftshader/i:/llvmpipe/i);
  if(mode!=='baseline')assert.doesNotMatch(id,/swiftshader|nvidia|tesla|radeon|intel\(r\)/i);
  assert.equal(context.antialias,true);assert.equal(context.width,width);assert.equal(context.height,height);
  if(baselineContext===null)baselineContext=context;
  assert.deepEqual(context,baselineContext);
  result.compatible=true;
  for(let i=0;i<3;i++)await page.evaluate(i=>window.atelier.render(i,{measureGpu:false}),i);
  for(const frame of frames){
   const clip=speech.find(s=>frame/30>=s.first&&frame/30<s.last);
   const mouth=clip?.mouth[Math.floor((frame/30-clip.first)*30)]??0;
   const t=performance.now();
   const data=await page.evaluate(([f,m])=>window.atelier.render(f,{mouth:m,measureGpu:false}),[frame,mouth]);
   const bytes=Buffer.from(data.image.split(',')[1],'base64');
   const digest=hash(bytes);
   if(mode==='baseline'&&round===0)reference.set(frame,digest);
   result.rows.push({frame,wallMs:performance.now()-t,readbackMs:data.readbackMs,digest,identical:digest===reference.get(frame)});
   if(round===0){
    await fs.mkdir(path.join(outputDir,'samples',mode),{recursive:true});
    await fs.writeFile(path.join(outputDir,'samples',mode,String(frame)+'.webp'),bytes);
   }
  }
  assert.deepEqual(errors,[]);
  result.wallMedianMs=median(result.rows.map(r=>r.wallMs));
  result.identicalFrames=result.rows.filter(r=>r.identical).length;
 }catch(e){
  result.compatible=false;result.failure=e.name;
  // Diagnostic only; no automatic fallback or selection.
  console.error(mode,e.message);
  if(mode==='baseline')throw e;
 }finally{
  if(browser)await browser.close();
  await fs.writeFile(path.join(outputDir,'drivers.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(result));
 }
}
try{
 for(const [round,order] of [[0,['baseline','mesa-llvmpipe']],[1,['mesa-llvmpipe','baseline']]])for(const mode of order)await test(mode,round);
 const ok=Object.entries(report.cases).filter(([,cases])=>cases.every(c=>c.compatible));
 const summary={...report,cases:Object.fromEntries(ok.map(([mode,cases])=>[mode,{count:cases.reduce((s,c)=>s+c.rows.length,0),wallMedianMs:median(cases.flatMap(c=>c.rows.map(r=>r.wallMs))),identicalFrames:cases.reduce((s,c)=>s+c.identicalFrames,0)}]))};
 await fs.writeFile(path.join(outputDir,'microbench.json'),JSON.stringify(summary,null,2));
}finally{await vite.close()}
