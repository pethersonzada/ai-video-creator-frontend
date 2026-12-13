import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
await fs.mkdir('../cinema-artifacts',{recursive:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.text().startsWith('EXPORT_'))console.log(m.text());});
 await page.goto('http://127.0.0.1:4173/studio.html#estudio',{waitUntil:'domcontentloaded'});
 const result=await page.evaluate(async()=>{
  const {assisted}=await import('/studio/assisted.js');
  const {renderMovie}=await import('/studio/export.js');
  const {subtitles}=await import('/studio/subtitles.js');
  const board=assisted('O sinal da floresta','[react] A luz sumiu.\n[meet] Ela encontrou o amigo.',{world:'forest',cinema:true}).board;
  let srt='';const c=new AbortController();
  const blob=await renderMovie(board,720,()=>{},c.signal,{voiceId:'pt_BR-faber-medium',onTimeline:t=>{srt=subtitles(t);}});
  return {url:URL.createObjectURL(blob),bytes:blob.size,srt};
 });
 assert.ok(result.bytes>1000&&result.srt.includes('Ela encontrou o amigo.'));
 const event=page.waitForEvent('download');
 await page.evaluate(url=>{const a=document.createElement('a');a.href=url;a.download='cinema-v2-forest.mp4';a.click();},result.url);
 await (await event).saveAs('../cinema-artifacts/cinema-v2-forest.mp4');
 await fs.writeFile('../cinema-artifacts/cinema-v2-forest.srt',result.srt);
 await page.evaluate(url=>URL.revokeObjectURL(url),result.url);
 assert.deepEqual(errors,[]);
 console.log('PASS: real forest export with Piper voice and SRT');
}finally{await browser.close();}
