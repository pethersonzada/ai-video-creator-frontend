import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const context=await browser.newContext({viewport:{width:390,height:844}});
let saved=null,oauth=null,finishes=0,logins=0,engineRequests=0,captureAllowed=false,captureProtected=true,rejectCapture=false,releaseCaptureAck=null;
// Intentionally make WebGL unavailable. Authentication must not initialize or fetch the engine.
const page=await context.newPage();
page.setDefaultTimeout(15000);
await page.exposeFunction('fixtureSave',v=>{saved=v;});
await page.exposeFunction('fixtureRead',()=>saved);
await page.exposeFunction('fixtureClear',()=>{saved=null;});
await page.exposeFunction('fixtureCapture',async v=>{
  if(typeof v.allowed==='boolean'){
    await new Promise(r=>setTimeout(r,120));
    if(releaseCaptureAck)await releaseCaptureAck;
    if(rejectCapture){rejectCapture=false;throw Error('simulated native preference rejection');}
    captureAllowed=v.allowed;
  }
  if(typeof v.sensitive==='boolean')captureProtected=!captureAllowed||v.sensitive;
  return {allowed:captureAllowed,protected:captureProtected};
});
await page.exposeFunction('fixtureOpen',v=>{oauth=v;});
await page.exposeFunction('fixtureTake',state=>{if(oauth?.state!==state)return null;const out={browser:oauth.browser};oauth=null;return out;});
await page.route('**/assets/composite-*.js',route=>{engineRequests++;return route.abort();});
await page.addInitScript(()=>{
  window.__avcCanvasCalls=[];
  const getContext=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(type,...args){window.__avcCanvasCalls.push(type);if(String(type).startsWith('webgl'))return null;return getContext.call(this,type,...args);};
  window.Capacitor={isNativePlatform:()=>true,Plugins:{
    AvcNative:{
      screenCapture:v=>window.fixtureCapture(v),
      readSession:()=>window.fixtureRead(),saveSession:v=>window.fixtureSave(v),clearSession:()=>window.fixtureClear(),clearStoredSession:()=>window.fixtureClear(),
      appLinks:async()=>({stateObservable:true,verified:true}),openOAuth:v=>window.fixtureOpen(v),takeOAuth:({state})=>window.fixtureTake(state)
    },
    App:{
      addListener:(event,fn)=>{if(event==='backButton')throw Error('simulated unavailable native back listener');if(event==='appUrlOpen')window.fixtureReturn=fn;return Promise.resolve({remove:async()=>{}});},
      getLaunchUrl:async()=>null
    },
    // A synchronous failure in optional updater must not block the private auth UI.
    AvcUpdate:{addListener:()=>{throw Error('simulated unavailable updater bridge');}}
  }};
});
const state='a'.repeat(43);
const info={accountId:'12345678-1234-4321-8234-123456789abc',username:'fixture',displayName:'Pessoa Teste',email:'pessoa@example.test',admin:false};
await page.route('**/api/**',async route=>{
 const req=route.request(),path=new URL(req.url()).pathname,headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type,authorization','access-control-allow-methods':'GET,POST,OPTIONS'};
 if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
 let json={},status=200;
 if(path.endsWith('/auth/capabilities'))json={emailRegistration:true,passwordRecovery:false};
 else if(path.endsWith('/google/status'))json={enabled:true};
 else if(path.endsWith('/auth/login')){const data=req.postDataJSON();logins++;assert.equal(data.username,'pessoa@example.test');status=data.password==='fixture-password-123'?200:401;json=status===200?{token:'fixture-session',username:'fixture',admin:false}:{detail:'Credenciais inválidas.'};}
 else if(path.endsWith('/auth/status')){const valid=req.headers().authorization==='Bearer fixture-session';status=valid?200:401;json=valid?info:{detail:'Sessão expirada.'};}
 else if(path.endsWith('/auth/logout'))json={};
 else if(path.endsWith('/google/start'))json={state,url:'https://accounts.google.com/o/oauth2/v2/auth?state='+state};
 else if(path.endsWith('/google/finish')){finishes++;const data=req.postDataJSON();assert.equal(data.state,state);assert.equal(data.code,'fixture-code');assert.equal(typeof data.browser,'string');json={token:'fixture-session',username:'fixture',admin:false};}
 else if(path.endsWith('/google/profile'))json={linked:false};
 else if(path.endsWith('/production/capabilities'))json={contract:'cinema-production-v1',maxParts:8,targets:['auto','groq','openrouter'],budgetUsd:0};
 else if(path.endsWith('/ai/providers'))json={providers:[{id:'groq',allowed_models:['fixture-model'],models:[],enabled:false,free_attested:false}],ratings:[]};
 else if(path.endsWith('/projects')||path.endsWith('/jobs')||path.endsWith('/production/series')||path.endsWith('/production/ideas'))json=[];
 await route.fulfill({status,json,headers});
});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const report={fixture:true,physical:false,realGoogle:false,tests:[]};
try{
 await page.goto('http://127.0.0.1:4173/studio.html#estudio');
 await page.locator('body[data-account=signed-out]').waitFor();
 assert.equal(await page.locator('[data-screen=estudio]').isVisible(),false);
 const assertCold=async()=>{assert.equal(engineRequests,0);assert.deepEqual(await page.evaluate(()=>window.__avcCanvasCalls),[]);assert.equal(await page.locator('body').getAttribute('data-preview-state'),'idle');};
 await assertCold();
 report.tests.push('private startup despite optional native bridge failures and unavailable WebGL; no canvas or engine request');
 const login=page.locator('[data-login]');
 const loginCapture=page.locator('[data-auth-capture] [data-screen-capture]');
 const setCapture=async(control,desired)=>{
  if(desired)await control.check();else await control.uncheck();
  await page.waitForFunction(()=>[...document.querySelectorAll('[data-screen-capture]')].every(c=>!c.disabled));
  assert.equal(await control.isChecked(),desired);
  assert.deepEqual(await page.locator('[data-screen-capture]').evaluateAll(cs=>cs.map(c=>c.checked)),[desired,desired]);
  assert.equal(captureAllowed,desired);
 };
 await loginCapture.waitFor();
 let release;releaseCaptureAck=new Promise(r=>{release=r;});
 try{
  await loginCapture.check();
  assert.equal(await loginCapture.isChecked(),true,'Requested state must survive an asynchronous bridge ACK');
  assert.equal(await loginCapture.isDisabled(),true);
  assert.equal(captureAllowed,false);assert.equal(captureProtected,true);
  assert.deepEqual(await page.locator('[data-screen-capture]').evaluateAll(cs=>cs.map(c=>c.checked)),[true,true]);
 }finally{release();releaseCaptureAck=null;}
 await page.waitForFunction(()=>document.querySelector('[data-login] input[name=password]').readOnly && !document.querySelector('[data-auth-capture] [data-screen-capture]').disabled);
 assert.equal(captureAllowed,true);assert.equal(captureProtected,false);
 await login.locator('[name=password]').click();
 await page.waitForFunction(()=>!document.querySelector('[data-login] input[name=password]').readOnly);
 assert.equal(captureProtected,true);
 await setCapture(loginCapture,false);
 await page.waitForFunction(()=>!document.querySelector('[data-auth-capture] [data-screen-capture]').disabled);
 assert.equal(captureAllowed,false);assert.equal(captureProtected,true);
 rejectCapture=true;
 await loginCapture.check();
 await page.waitForFunction(()=>[...document.querySelectorAll('[data-screen-capture]')].every(c=>!c.disabled&&!c.checked));
 assert.equal(captureAllowed,false);assert.equal(captureProtected,true);
 assert.equal(await login.locator('[name=password]').getAttribute('readonly'),null);
 report.tests.push('delayed native capture ACK preserves requested state, rejected change rolls back safely; updater unavailable');

 await login.locator('[name=username]').fill('pessoa@example.test');
 await login.locator('[name=password]').fill('invalid-password-123');
 await login.locator('button[type=submit]').click();
 await page.locator('[data-auth-status]').getByText('Credenciais inválidas.').waitFor();
 await assertCold();
 await login.locator('[name=password]').fill('fixture-password-123');
 await login.locator('button[type=submit]').click();
 await page.locator('body[data-account=signed-in]').waitFor();
 for(let i=0;i<20&&!saved;i++)await new Promise(r=>setTimeout(r,100));
 assert.equal(saved?.token,'fixture-session');assert.equal(logins,2);await assertCold();
 report.tests.push('traditional login rejected invalid credentials and persisted valid token through mock vault');
 await page.locator('[data-route-link=conta]').click();
 await page.locator('.avc-settings-nav').getByRole('button',{name:/Preferências/}).click();
 const privateCapture=page.locator('[data-avc-settings=preferences] [data-screen-capture]');
 await setCapture(privateCapture,true);
 await page.waitForFunction(()=>!document.querySelector('[data-avc-settings=preferences] [data-screen-capture]').disabled);
 assert.equal(captureAllowed,true);assert.equal(captureProtected,false);
 await page.getByRole('button',{name:'Todas as configurações'}).click();
 await page.locator('.avc-settings-nav').getByRole('button',{name:/Provedores/}).click();
 const integration=page.locator('.avc-integration').filter({hasText:'Groq'});
 await integration.locator(':scope > summary').click();
 const apiKey=page.getByLabel('Chave de API de groq');
 await apiKey.waitFor();
 assert.equal(await apiKey.getAttribute('readonly'),'');
 await apiKey.click();
 await page.waitForFunction(()=>!document.querySelector('input[aria-label="Chave de API de groq"]').readOnly);
 assert.equal(captureProtected,true);
 await page.getByRole('button',{name:'Todas as configurações'}).click();
 await page.locator('.avc-settings-nav').getByRole('button',{name:/Preferências/}).click();
 await setCapture(privateCapture,false);
 await page.waitForFunction(()=>!document.querySelector('[data-avc-settings=preferences] [data-screen-capture]').disabled);
 assert.equal(captureAllowed,false);assert.equal(captureProtected,true);
 report.tests.push('capture controls on login and account, credential and BYOK editing protected before input');

 await page.reload();await page.locator('body[data-account=signed-in]').waitFor();assert.equal(logins,2);
 report.tests.push('session restored after reload without password');
 await page.locator('[data-route-link=conta]').click();
 await page.locator('.avc-settings-nav').getByRole('button',{name:/Segurança/}).click();
 await page.locator('[data-logout]').click();await page.locator('body[data-account=signed-out]').waitFor();assert.equal(saved,null);
 await page.locator('[data-google-login]:enabled').click();
 for(let i=0;i<20&&!oauth;i++)await new Promise(r=>setTimeout(r,100));
 assert.equal(oauth?.state,state);
 const callback='https://ai-video-creator-pearl.vercel.app/android-oauth-return.html?state='+state+'&code=fixture-code';
 await page.evaluate(()=>window.fixtureReturn({url:'https://evil.example/android-oauth-return.html?state='+'a'.repeat(43)+'&code=fixture-code'}));
 await page.evaluate(()=>window.fixtureReturn({url:'https://ai-video-creator-pearl.vercel.app/android-oauth-return.html?state='+'b'.repeat(43)+'&code=fixture-code'}));
 await page.waitForTimeout(200);assert.equal(finishes,0);
 await page.evaluate(url=>window.fixtureReturn({url}),callback);
 await page.locator('body[data-account=signed-in]').waitFor();assert.equal(finishes,1);
 await page.evaluate(url=>window.fixtureReturn({url}),callback);
 await page.waitForTimeout(200);assert.equal(finishes,1);
 await assertCold();
 report.tests.push('native OAuth callback rejects wrong origin/state and replay without starting renderer');
 await page.locator('[data-route-link=estudio]').click();
 await page.locator('body[data-preview-state=failed]').waitFor();
 assert.ok(engineRequests>0,'Expected private renderer request only after opening studio');
 await page.locator('[data-route-link=conta]').click();
 await page.locator('.avc-settings-nav').getByRole('button',{name:/Segurança/}).click();
 await page.locator('[data-logout]').click();
 await page.locator('body[data-account=signed-out]').waitFor();assert.equal(saved,null);
 assert.equal(await page.locator('body').getAttribute('data-preview-state'),'idle');
 report.tests.push('engine loading failure does not prevent account navigation or logout');
 assert.deepEqual(errors,[]);
 report.status='passed';
}finally{await browser.close();await fs.mkdir('../native-auth-artifacts',{recursive:true});await fs.writeFile('../native-auth-artifacts/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}
