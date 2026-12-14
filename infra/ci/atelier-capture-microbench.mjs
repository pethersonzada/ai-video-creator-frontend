// Diagnostic only. Run in the pinned Atelier checkout, never in the app or production worker.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createServer as httpServer} from 'node:http';
import {once} from 'node:events';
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
// Two representative frames per shot, preserving cuts and absolute mouth positions.
const frames=compiled.shots.flatMap(s=>[s.first+Math.floor((s.end-s.first)*.19),s.first+Math.floor((s.end-s.first)*.71)]);
const args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'];
const vite=await createServer({server:{host:'127.0.0.1',port:4194,strictPort:true,hmr:false,watch:null}});await vite.listen();
let received=null;
const sink=httpServer((req,res)=>{
  res.setHeader('Access-Control-Allow-Origin','http://127.0.0.1:4194');
  if(req.method==='OPTIONS'){res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','content-type');res.end();return;}
  if(req.method!=='POST'||req.url!=='/frame'||received!==null){res.writeHead(400).end();return;}
  const chunks=[];let n=0;
  req.on('data',b=>{n+=b.length;if(n>width*height*4+65536)req.destroy();else chunks.push(b)});
  req.on('end',()=>{received=Buffer.concat(chunks);res.end('ok')});
});
sink.listen(0,'127.0.0.1');await once(sink,'listening');
const url='http://127.0.0.1:'+sink.address().port+'/frame';
const browser=await chromium.launch({args});
const metrics=[],references=new Map();
const median=xs=>{const s=[...xs].sort((a,b)=>a-b);return s[Math.floor(s.length/2)]??null};
async function runCase(mode,round){
 const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto('http://127.0.0.1:4194/atelier/index.html');
  await page.waitForFunction(()=>Boolean(window.Atelier));
  const launch=await page.evaluate(([source,options])=>window.Atelier.create(source,options),[source,options]);
  assert.equal(launch.length,1048);
  assert.match(JSON.stringify(launch.identification),/swiftshader/i);
  const ext=await page.evaluate(()=>!!window.atelier.canvas.getContext('webgl2').getExtension('EXT_disjoint_timer_query_webgl2'));
  // Warm up identical first three frames, not part of timing.
  for(let i=0;i<3;i++)await page.evaluate(i=>window.atelier.render(i,{measureGpu:true}),i);
  for(const frame of frames){
   const clip=speech.find(s=>frame/30>=s.first&&frame/30<s.last);
   const mouth=clip?.mouth[Math.floor((frame/30-clip.first)*30)]??0;
   received=null;
   const t=performance.now();
   const data=await page.evaluate(async ({mode,frame,mouth,url,width,height})=>{
    const atelier=window.atelier,canvas=atelier.canvas,gl=canvas.getContext('webgl2');
    const now=()=>performance.now();
    const blobFrom=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('blob')),'image/webp',.92));
    const asDataURL=b=>new Promise((resolve,reject)=>{const f=new FileReader();f.onload=()=>resolve(f.result);f.onerror=reject;f.readAsDataURL(b)});
    const t=now();
    if(mode==='baseline'||mode==='no-query'){
      const result=atelier.render(frame,{mouth,measureGpu:mode==='baseline'});
      return {...result,browserMs:now()-t};
    }
    const result=atelier.render(frame,{mouth,capture:false,measureGpu:false});
    const submitted=now();
    if(mode==='finish-webp'){
      gl.finish();const synced=now();
      const image=canvas.toDataURL('image/webp',.92);
      return {...result,image,syncMs:synced-submitted,webpAndBase64Ms:now()-synced,browserMs:now()-t};
    }
    if(mode==='blob-binary'){
      const blob=await blobFrom(canvas),captured=now();
      const response=await fetch(url,{method:'POST',body:blob});assertResponse(response);
      await response.text();
      return {...result,blobMs:captured-submitted,httpMs:now()-captured,browserMs:now()-t};
    }
    if(mode==='split-readback'||mode==='raw-binary'){
      gl.finish();const synced=now();
      const pixels=new Uint8Array(width*height*4);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      if(gl.getError()!==gl.NO_ERROR)throw Error('readPixels failed');
      const read=now();
      if(mode==='raw-binary'){
        const response=await fetch(url,{method:'POST',body:pixels});assertResponse(response);await response.text();
        return {...result,syncMs:synced-submitted,readPixelsMs:read-synced,httpMs:now()-read,browserMs:now()-t};
      }
      // Diagnostic split: reverse GL rows and encode the same RGBA in a separate 2D canvas.
      const rgba=new Uint8ClampedArray(pixels.length),stride=width*4;
      for(let y=0;y<height;y++)rgba.set(pixels.subarray(y*stride,(y+1)*stride),(height-1-y)*stride);
      const c=document.createElement('canvas');c.width=width;c.height=height;
      c.getContext('2d').putImageData(new ImageData(rgba,width,height),0,0);
      const copied=now();
      const blob=await blobFrom(c),encoded=now(),image=await asDataURL(blob),serialized=now();
      return {...result,image,syncMs:synced-submitted,readPixelsMs:read-synced,copyMs:copied-read,webpMs:encoded-copied,base64Ms:serialized-encoded,browserMs:serialized-t};
    }
    throw Error('unknown case');
    function assertResponse(response){if(!response.ok)throw Error('transport failed')}
   },{mode,frame,mouth,url,width,height});
   const returned=performance.now(),{image,...values}=data;
   const decodeStart=performance.now();
   const bytes=image?Buffer.from(image.split(',')[1],'base64'):received;
   assert.ok(bytes?.length);
   const decodeMs=performance.now()-decodeStart;
   assert.ok(mode==='raw-binary'?bytes.length===width*height*4:bytes.subarray(8,12).toString()==='WEBP');
   const digest=hash(bytes);
   // Store selected source samples for independent image/quality checks; no private data.
   if(round===0){
     await fs.mkdir(path.join(outputDir,'samples',mode),{recursive:true});
     await fs.writeFile(path.join(outputDir,'samples',mode,String(frame)+(mode==='raw-binary'?'.rgba':'.webp')),bytes);
   }
   if(mode==='baseline'&&round===0)references.set(frame,digest);
   const row={mode,round,frame,timerExtension:ext,identification:launch.identification,...values,wallMs:returned-t+decodeMs,
      evaluateOverheadMs:Math.max(0,returned-t-values.browserMs),nodeBase64Ms:image?decodeMs:0,bytes:bytes.length,sha256:digest,
      identicalToBaseline:digest===references.get(frame)};
   metrics.push(row);
   console.log(JSON.stringify(row));
  }
  assert.deepEqual(errors,[]);
 }finally{await page.close()}
}
try{
 // Reverse variant order in second round to mitigate warming/runner drift.
 const modes=['baseline','no-query','finish-webp','blob-binary','split-readback','raw-binary'];
 for(const [round,order] of [modes,[...modes].reverse()].entries()){
  for(const mode of order)await runCase(mode,round);
 }
 const report={boardSha256:hash(raw),voiceMs,frames,width,height,profile:'cinema-720',rows:metrics,cases:{}};
 for(const mode of modes){
  const rows=metrics.filter(r=>r.mode===mode);
  report.cases[mode]={count:rows.length,identical:rows.filter(r=>r.identicalToBaseline).length};
  for(const name of ['wallMs','poseMs','submitMs','rasterGpuMs','readbackMs','syncMs','readPixelsMs','webpAndBase64Ms','webpMs','base64Ms','copyMs','blobMs','httpMs','evaluateOverheadMs','nodeBase64Ms']){
   report.cases[mode][name]=median(rows.map(r=>r[name]).filter(Number.isFinite));
  }
 }
 await fs.writeFile(path.join(outputDir,'microbench.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify(report.cases));
}finally{await browser.close();await vite.close();sink.close()}
