import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 page.on('pageerror',e=>console.error('PAGE ERROR',e.message));
 page.on('console',m=>{if(m.text().startsWith('EXPORT_'))console.log(m.text());});
 await page.goto('http://127.0.0.1:4173/studio.html#estudio',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>document.querySelector('#scene').options.length>0,undefined,{timeout:30000});
 assert.equal(await page.locator('#size').inputValue(),'720');
 assert.equal(await page.locator('#kind').inputValue(),'assisted');
 assert.equal(await page.locator('#kind option[value=codex]').isDisabled(),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await mkdir('../sprint-artifacts',{recursive:true});
 await page.locator('.cue-details summary').click();
 for(const [scene,cue,name] of [[0,0,'phone-ring'],[0,1,'phone-answer'],[1,2,'door-open'],[2,0,'run']]){
  await page.locator('#scene').selectOption(String(scene));
  await page.locator('#cue').selectOption(String(cue));
  await page.locator('#phase').evaluate(el=>{el.value=65;el.dispatchEvent(new Event('input'));});
  await page.locator('#preview').screenshot({path:'../sprint-artifacts/'+name+'.png'});
 }
 await page.locator('[data-route-link=inicio]').click();
 await page.locator('[data-example=phone-pilot]').click();
 await page.locator('[data-route-link=inicio]').click();
 await page.locator('[data-example=cinematic]').click();
 assert.match(await page.locator('#status').innerText(),/abismo/i);
 await page.locator('[data-route-link=inicio]').click();
 await page.locator('[data-example=phone-pilot]').click();
 await page.screenshot({path:'../sprint-artifacts/mobile.png',fullPage:true});
 console.log('PASS: studio route, mobile viewport, mode gate, pilot, four rendered shots, Abismo retained');
 if(process.env.EXPORT_PILOT==='1'||process.env.EXPORT_SHORT==='1'){
   if(process.env.EXPORT_SHORT==='1'){
     await page.locator('[data-studio-view=script]').click();
     await page.locator('#theme').fill('Teste de exportação');
     if(await page.locator('.avc-text-mode summary').isVisible())await page.locator('.avc-text-mode summary').click();
     await page.locator('#script').fill('[ring] O telefone tocou.\n[answer] Caio atendeu.');
     if(!(await page.locator('#duration').isVisible()))await page.getByText('Voz, duração e ambiente',{exact:true}).click();
     await page.locator('#duration').selectOption('0');
     await page.locator('#plan').click();
     await page.waitForFunction(()=>document.querySelector('#make').disabled===false);
   }
   await page.locator('#make').click();
   let last='';
   const start=Date.now();let lastAdvance=start,lastProgress=-1;
   const maxMs=Number(process.env.EXPORT_MAX_MINUTES||32)*60000;
   while(Date.now()-start<maxMs){
     const status=await page.locator('#status').innerText();
     if(status!==last){console.log(status);last=status;lastAdvance=Date.now();}
     const progress=await page.locator('#progress').evaluate(e=>e.value);
     if(progress>lastProgress){lastProgress=progress;lastAdvance=Date.now();}
     if(Date.now()-lastAdvance>180000)throw Error('Export stalled for 180s: '+status);
     if(await page.locator('#download').isVisible()){
       const event=page.waitForEvent('download');
       await page.locator('#download').click();
       const download=await event;
       await download.saveAs(process.env.EXPORT_SHORT==='1'?'../sprint-artifacts/export-smoke.mp4':'../sprint-artifacts/dez-minutos-sem-resposta.mp4');
       if(await page.locator('#subtitles').isVisible()){const srtEvent=page.waitForEvent('download');await page.locator('#subtitles').click();await (await srtEvent).saveAs('../sprint-artifacts/legendas.srt');}
       console.log('PASS: browser produced real MP4');break;
     }
     if(await page.locator('#make').isEnabled())throw Error(status);
     await new Promise(r=>setTimeout(r,1500));
   }
   assert.equal(await page.locator('#download').isVisible(),true,'export hard deadline exceeded; last status='+last);
 }
}finally{await browser.close();}
