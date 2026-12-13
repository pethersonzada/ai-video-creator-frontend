import {chromium} from 'playwright';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const mode=process.env.GRAPHICS_MODE||'swiftshader';
if(!['swiftshader','nvidia','webgpu'].includes(mode))throw Error('Unknown mode');
const out=process.env.GRAPHICS_OUT||path.join(root,'../graphics-lab-output');
await fs.mkdir(out,{recursive:true});
const allowed=new Map([['/',path.join(root,'../lab/graphics/scene.html')],...['three.module.js','three.core.js','three.webgpu.js','three.webgpu.nodes.js','three.tsl.js'].map(file=>['/three/'+file,path.join(root,'node_modules/three/build',file)])]);
const server=createServer(async(req,res)=>{try{const file=allowed.get(req.url);if(!file){res.writeHead(404).end();return;}res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html':'text/javascript'}).end(await fs.readFile(file));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser, report=[];
try{
 const flags=mode==='swiftshader'?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:['--use-angle=vulkan','--enable-features=Vulkan','--enable-unsafe-webgpu','--disable-software-rasterizer','--enable-gpu'];
 browser=await chromium.launch({args:[...flags,'--disable-dev-shm-usage']});
 for(const [width,height] of [[720,1280],[1080,1920]]){
   const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
   try{
     await page.goto('http://127.0.0.1:'+server.address().port);
     await page.waitForFunction(()=>typeof window.runBenchmark==='function');
     const value=await page.evaluate(options=>window.runBenchmark(options),{mode,width,height,frames:30});
     assert.ok(Number.isFinite(value.fps)&&value.fps>0);
     await page.screenshot({path:path.join(out,mode+'-'+width+'.png')});
     report.push({...value,status:'verified'});
   }catch(error){report.push({mode,width,height,status:'not_verified',error:error.message});}
   finally{await page.close();}
 }
}finally{
 await browser?.close();server.close();
 await fs.writeFile(path.join(out,mode+'.json'),JSON.stringify(report,null,2));
}
console.log(JSON.stringify(report,null,2));
assert.equal(report.filter(r=>r.status==='verified').length,2,'Both resolutions must render using the requested backend');
