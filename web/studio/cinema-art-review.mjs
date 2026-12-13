import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from 'playwright';
const root='../art-proof';await fs.mkdir(root,{recursive:true});
const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:4173/studio.html#estudio');
 const result=await page.evaluate(async()=>{
  const {validateBoard}=await import('/studio/story.js');const {createComposite}=await import('/studio/composite.js');
  const {default:source}=await import('/studio/cinema-o-aviso-voice.json');const board=validateBoard(source);
  const out=[];
  for(const style of ['hybrid','expressive']){
   const canvas=document.createElement('canvas'),composite=createComposite(canvas,board,405,720,{overlays:false,characterStyle:style,finish:{dof:.32,bloom:.28}});
   const draw=(beat,u)=>{composite.draw('reach',9+u,u,'',false,u,beat,u);return {frame:canvas.toDataURL(),stats:composite.stats()};};
   const beats=[board.scenes[0].blocking[2],board.scenes[0].blocking[3],board.scenes[1].blocking[0],board.scenes[1].blocking[2]];
   const stills=beats.map((beat,i)=>({i,...draw(beat,.55)}));
   const before=draw(beats[1],.35).frame;draw(beats[1],.8);const after=draw(beats[1],.35).frame;
   const frames=[];const start=performance.now();
   for(let n=0;n<30;n++)frames.push(draw(beats[0],.1+n*.8/29).frame);
   out.push({style,stills,frames,elapsedMs:performance.now()-start,deterministic:before===after});composite.dispose();
  }return out;
 });
 assert.deepEqual(errors,[]);assert.ok(result.every(x=>x.deterministic));
 assert.ok(result[0].stills.some((s,i)=>s.frame!==result[1].stills[i].frame));
 for(const x of result){
  await fs.mkdir(root+'/'+x.style,{recursive:true});
  for(const [n,frame] of x.frames.entries())await fs.writeFile(root+'/'+x.style+'/frame-'+String(n).padStart(3,'0')+'.png',Buffer.from(frame.split(',')[1],'base64'));
  for(const s of x.stills){await fs.writeFile(root+'/'+x.style+'-'+s.i+'.png',Buffer.from(s.frame.split(',')[1],'base64'));delete s.frame;assert.ok(Number.isFinite(s.stats.contactError)&&s.stats.contactError<.08);}
  delete x.frames;
 }
 await fs.writeFile(root+'/metrics.json',JSON.stringify({renderer:'SwiftShader',proof:'silent 405x720 / 30 frames, same fixture and camera; not production throughput',result},null,2));
}finally{await browser.close();}
