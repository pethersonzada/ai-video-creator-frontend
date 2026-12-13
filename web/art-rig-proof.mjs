import fs from 'node:fs/promises';import assert from 'node:assert/strict';import {chromium} from 'playwright';
const root='../rig-proof-artifacts';await fs.mkdir(root,{recursive:true});
const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{const page=await browser.newPage({viewport:{width:360,height:640}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto('http://127.0.0.1:4173/art-rig-proof.html');await page.waitForFunction(()=>Boolean(window.rigReport),{},{timeout:60000});
const report=await page.evaluate(()=>window.rigReport);const variants=[];
for(const style of ['flat','cinematic']){await fs.mkdir(root+'/'+style,{recursive:true});const start=performance.now(),hashes=new Set();let stats;
for(let f=0;f<180;f++){const shot=await page.evaluate(([f,style])=>window.drawRig(f,style),[f,style]);stats={calls:shot.calls,triangles:shot.triangles};const buf=Buffer.from(shot.image.split(',')[1],'base64');hashes.add(buf.subarray(-128).toString('base64')+buf.length);await fs.writeFile(root+'/'+style+'/frame-'+String(f).padStart(3,'0')+'.png',buf);if([0,45,90,135,179].includes(f))await fs.writeFile(root+'/'+style+'-'+f+'.png',buf);}
assert.ok(hashes.size>20);assert.ok(stats.calls>0&&stats.triangles>1000);variants.push({style,elapsedSeconds:(performance.now()-start)/1000,uniqueFrameSignatures:hashes.size,...stats});}
assert.deepEqual(errors,[]);await fs.writeFile(root+'/report.json',JSON.stringify({...report,variants},null,2));
}finally{await browser.close();}
