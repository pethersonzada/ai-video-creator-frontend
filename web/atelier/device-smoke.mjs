// Browser acceptance of the same static distribution used by Android.
// The storyboard is an explicitly synthetic test fixture; the voice and MP4 are real.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const dir=path.resolve('device-dist'),assets=process.env.AVC_DEVICE_TEST_ASSETS;
assert.ok(assets);
const id='550e8400-e29b-41d4-a716-446655440000';
const text=[
'A chuva caiu sobre a estação quando Joana percebeu que todas as luzes haviam apagado.',
'Ela seguiu os sinais de um rádio antigo até encontrar o painel que controlava a energia.',
'Ao olhar pela janela, percebeu uma luz distante que piscava sempre no mesmo intervalo.',
'Joana decidiu ligar o último interruptor. A estação voltou a funcionar e o sinal desapareceu.'
];
const board={version:2,kind:'fiction',title:'A estação na chuva',genre:'suspense',world:'city',duration:30,narratorVoice:'pm_santa',
cast:[{id:'joana',name:'Joana',profile:'operator',suit:'#315661',skin:'#b97758',hair:'#282133',hairStyle:'bun',voiceId:'pf_dora'}],
scenes:[{label:'Estação',stage:'relay-yard',shots:text.slice(0,2).map((line,i)=>({intent:'Joana investiga.',line,light:'work',speaker:'narrator',camera:{format:i?'medium':'wide',subject:'joana'},actors:[{id:'joana',pose:'listen',mood:'focus',at:[0,0,1]}]}))},
{label:'Painel',stage:'relay-control',shots:text.slice(2).map((line,i)=>({intent:'Joana reage.',line,light:'work',speaker:'joana',camera:{format:i?'close':'medium',subject:'joana'},actors:[{id:'joana',pose:'listen',mood:'relief',at:[0,0,1]}]}))}]};
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.wasm':'application/wasm','.data':'application/octet-stream'};
const modelFiles=['onnx/model_quantized.onnx','tokenizer.json','voices/pf_dora.bin','voices/pm_santa.bin','voices/pm_alex.bin'];
const server=createServer(async(req,res)=>{
 try{
   if(req.url==='/api/device-render/redeem'&&req.method==='POST'){
      for await(const _ of req){}
      res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({board,jobId:id}));return;
   }
   const u=new URL(req.url,'http://127.0.0.1');
   if(u.pathname.startsWith('/test-models/')){
     const suffix=u.pathname.slice('/test-models/'.length);
     if(!modelFiles.includes(suffix))throw Error();
     const file=path.join(assets,suffix),info=await stat(file);
     res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':info.size,'Access-Control-Allow-Origin':'*'});
     createReadStream(file).pipe(res);return;
   }
   if(!u.pathname.startsWith('/avc-render/')){res.writeHead(404);res.end();return;}
   const file=path.resolve(dir,u.pathname.slice('/avc-render/'.length));
   if(!file.startsWith(dir+path.sep)||!(await stat(file)).isFile())throw Error();
   res.writeHead(200,{'Content-Type':types[path.extname(file)]??'application/octet-stream'});res.end(await readFile(file));
 }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'chrome',args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
browser.on('disconnected',()=>console.log('Chrome disconnected'));
try{
 const page=await browser.newPage({acceptDownloads:true});
 page.on('pageerror',e=>console.log('browser error',e.message));
 page.on('crash',()=>console.log('Chrome renderer crashed'));
 page.on('console',m=>{if(m.text().startsWith('AVC_DEVICE_STAGE'))console.log(m.text());});
 page.on('requestfailed',r=>console.log('Request failed',new URL(r.url()).pathname,r.failure()?.errorText));
 await page.route('https://huggingface.co/**',async route=>{
   const pathname=new URL(route.request().url()).pathname;
   const suffix=pathname.split('/1939ad2a8e416c0acfeecc08a694d14ef25f2231/')[1];
   if(!suffix||!modelFiles.includes(suffix))return route.abort();
   // Do not base64-copy the large ONNX model through the DevTools connection.
   await route.fulfill({status:302,headers:{'access-control-allow-origin':'*',location:'http://127.0.0.1:'+server.address().port+'/test-models/'+suffix}});
 });
 await page.goto('http://127.0.0.1:'+server.address().port+'/avc-render/atelier/device.html#ticket='+'a'.repeat(43));
 await page.locator('#start').waitFor();
 await page.locator('#start').click({timeout:15000});
 await page.waitForFunction(()=>!document.querySelector('#save').hidden||document.querySelector('#status').textContent.startsWith('Falha:'),{},{timeout:1200000});
 const status=await page.locator('#status').textContent();console.log(status);
 assert.match(status,/MP4 concluído/);
 assert.ok(!page.url().includes('ticket='));
 await mkdir('../device-artifact',{recursive:true});
 const [movie]=await Promise.all([page.waitForEvent('download'),page.locator('#save').click()]);
 await movie.saveAs('../device-artifact/browser-fixture.mp4');
 const [srt]=await Promise.all([page.waitForEvent('download'),page.locator('#subtitles').click()]);
 await srt.saveAs('../device-artifact/browser-fixture.srt');
 const content=await readFile('../device-artifact/browser-fixture.srt','utf8');
 for(const line of text)assert.ok(content.includes(line));
 console.log('PASS: browser ticket handoff, original Kokoro voice, local MP4/SRT export.');
}finally{await browser.close();server.close();}
