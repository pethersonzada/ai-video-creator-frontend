import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CINEMA_CHROMIUM,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
await fs.mkdir('../cinema-artifacts',{recursive:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
 await page.goto('http://127.0.0.1:4173/studio.html#estudio',{waitUntil:'domcontentloaded'});
 const cases=['city','forest','desert','space','lab','ocean'];
 const result=await page.evaluate(async worlds=>{
  const {assisted}=await import('/studio/assisted.js');
  const {createComposite}=await import('/studio/composite.js');
  const output=[];
  for(const world of worlds){
   const board=assisted('O sinal desaparecido','[react] A luz se acendeu no horizonte.\n[walk] O explorador seguiu o sinal.\n[meet] Encontrou alguém no caminho.',{world,cinema:true,duration:45}).board;
   for(const economical of [true,false]){
    const canvas=document.createElement('canvas');
    const composite=createComposite(canvas,board,360,640,{overlays:false,economical,internalWidth:economical?240:360});
    try{
     const frames=[];
     for(const [index,scene] of board.scenes.entries()){
      const beat=scene.blocking[0];const start=performance.now();
      composite.draw(scene.action,2+index*2,.5,scene.lines[0],false,.5,beat,.5);
      const ms=performance.now()-start;const data=canvas.getContext('2d').getImageData(0,0,360,640).data;
      let min=255,max=0;for(let i=0;i<data.length;i+=4*37){const y=(data[i]+data[i+1]+data[i+2])/3;min=Math.min(min,y);max=Math.max(max,y);}
      const png=canvas.toDataURL('image/png');
      frames.push({index,stage:beat.stage,ms,variance:max-min,stats:composite.stats(),png});
     }
     const first=board.scenes[0];composite.draw(first.action,2,.5,first.lines[0],false,.5,first.blocking[0],.5);
     const deterministic=canvas.toDataURL('image/png')===frames[0].png;
     output.push({world,economical,deterministic,frames});
    }finally{composite.dispose();}
   }
  }
  return output;
 },cases);
 const report=[];
 for(const group of result){
  for(const frame of group.frames){
   const name=group.world+'-'+(group.economical?'eco':'high')+'-'+frame.index;
   await fs.writeFile('../cinema-artifacts/'+name+'.png',Buffer.from(frame.png.split(',')[1],'base64'));
   delete frame.png;
   assert.ok(frame.variance>15,'blank/low-contrast frame '+name);
   assert.ok(frame.stats.calls>0,'no render calls '+name);
   if(frame.stats.framing)assert.ok(frame.stats.framing.maxX<=.87&&frame.stats.framing.maxY<=.89,'portrait pair clipped '+name);
  }
  report.push(group);
 }
 await fs.writeFile('../cinema-artifacts/metrics.json',JSON.stringify(report,null,2));
 // Compare repeatable seeking independently of GPU timings; no invented FPS targets.
 assert.ok(report.every(x=>x.deterministic),'re-seek frame differs');
 console.log('PASS: six environments, economical/high quality, 36 real frames and deterministic seek.');
}finally{await browser.close();}
