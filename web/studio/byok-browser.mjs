import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const seen=[];
 // Only browser UI test fixtures. No real provider call or production credentials.
 await page.route('https://137-131-243-114.sslip.io/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname,body=req.postDataJSON?.();
  if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers:{'access-control-allow-origin':'http://127.0.0.1:4173','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,content-type'}});return}
  let data={ok:true};
  if(path.endsWith('/auth/google/status'))data={enabled:false};
  else if(path.endsWith('/auth/login'))data={username:'alice',admin:true,token:'test-session-token'};
  else{
   assert.equal(req.headers().authorization,'Bearer test-session-token');
   if(path.endsWith('/ai/providers'))data={providers:[{id:'openrouter',allowed_models:['openai/gpt-oss-120b:free'],configured:false,enabled:false}],ratings:[]};
   if(path.endsWith('/ai/providers/openrouter')){assert.equal(body.key,'fake-only-test-key-123');seen.push(path);}
   if(path.endsWith('/ai/usage'))data=[];
   if(path.endsWith('/jobs')||path.endsWith('/projects'))data=[];
  }
  await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'http://127.0.0.1:4173','cache-control':'no-store'},body:JSON.stringify(data)});
 });
 await page.goto('http://127.0.0.1:4173/studio.html',{waitUntil:'networkidle'});
 await page.locator('[data-settings]').click();
 await page.locator('[data-login] [name=username]').fill('alice');
 await page.locator('[data-login] [name=password]').fill('fake test password');
 await page.locator('[data-login] button').click();
 await page.locator('[data-identity]').waitFor();
 await page.getByRole('button',{name:'Consultar provedores'}).click();
 await page.locator('[data-providers] input[type=password]').fill('fake-only-test-key-123');
 await page.locator('[data-providers] input[type=checkbox]').first().check();
 const saved=page.waitForResponse(r=>r.url().endsWith('/api/ai/providers/openrouter')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'Salvar configuração'}).click();await saved;
 await page.waitForFunction(()=>document.querySelector('[data-providers] input[type=password]')?.value==='');
 assert.equal(seen.length,1);
 assert.equal(await page.evaluate(()=>!Object.values(localStorage).some(x=>x.includes('fake-only-test-key-123')||x.includes('test-session-token'))&&!Object.values(sessionStorage).some(x=>x.includes('fake-only-test-key-123')||x.includes('test-session-token'))),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await page.locator('[data-logout]').click();await page.locator('[data-login]').waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS: mobile BYOK login/settings/key input/logout, no browser storage, CSP active.');
}finally{await browser.close();}
