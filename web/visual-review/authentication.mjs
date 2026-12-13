import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const root='../auth-artifacts';await fs.mkdir(root,{recursive:true});
const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const sizes=[[320,640],[360,800],[390,844],[412,915],[768,1024],[1440,900]],report=[];
try{for(const [width,height] of sizes){
 const tag=width+'x'+height,context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1}),page=await context.newPage(),errors=[],calls=[];let signed=false;
 page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname,req=route.request().method()==='POST'?route.request().postDataJSON():null;
  let json={},status=200;
  if(path.endsWith('/auth/capabilities'))json={emailRegistration:true,passwordRecovery:false};
  else if(path.endsWith('/google/status'))json={enabled:true};
  else if(path.endsWith('/auth/login')){calls.push({operation:'login',identity:req.username});await new Promise(r=>setTimeout(r,450));status=401;json={detail:'Credenciais inválidas.'};}
  else if(path.endsWith('/auth/register')){calls.push({operation:'register',identity:req.username,display_name:req.display_name,keys:Object.keys(req).sort()});await new Promise(r=>setTimeout(r,450));if(req.invite==='fixture-invite'){signed=true;json={token:'fixture',username:'fixture',admin:false};status=201;}else{status=403;json={detail:'Convite inválido.'};}}
  else if(path.endsWith('/auth/status')){status=signed?200:401;json=signed?{accountId:'12345678-1234-4321-8234-123456789abc',username:'fixture',displayName:'Pessoa Teste',email:'pessoa@example.test',admin:false}:{detail:'Sessão expirada.'};}
  else if(path.endsWith('/auth/logout')){signed=false;json={};}
  else if(path.endsWith('/google/start')){calls.push({operation:'google-start'});status=503;json={detail:'Google indisponível neste teste.'};}
  else if(path.endsWith('/google/finish'))json={status:'invite_required',ticket:'fixture-ticket',email:'pessoa@example.test',name:'Pessoa Teste'};
  else if(path.endsWith('/production/capabilities'))json={contract:'cinema-production-v1',maxParts:6,targets:['auto','groq','openrouter'],budgetUsd:0};
  else if(path.endsWith('/ai/providers'))json={providers:[],ratings:[]};
  else if(path.endsWith('/projects')||path.endsWith('/jobs'))json=[];
  await route.fulfill({status,json});
 });
 const login=page.locator('[data-login]'),reg=page.locator('[data-signup]'),feedback=page.locator('[data-auth-status]');
 const shot=async name=>{await page.screenshot({path:root+'/'+tag+'-'+name+'.png',animations:'disabled',fullPage:true});};
 const privateHidden=async()=>{assert.equal(await page.locator('.rail').isVisible(),false);assert.equal(await page.locator('[data-private]').isVisible(),false);assert.equal(await page.locator('[data-screen=estudio]').isVisible(),false);assert.equal(await page.locator('dialog[open]').count(),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);};
 try{
  await page.goto('http://127.0.0.1:4173/studio.html#estudio');await page.locator('body[data-account=signed-out]').waitFor();
  await page.locator('[data-google-login]:enabled').waitFor();await privateHidden();await shot('login');
  await login.locator('[name=username]').fill('pessoa@example.test');await login.locator('[name=password]').fill('fixture-password-123');
  await login.locator('[data-password-toggle]').click();assert.equal(await login.locator('[name=password]').getAttribute('type'),'text');await login.locator('[data-password-toggle]').click();
  await login.locator('button[type=submit]').click();await login.getByRole('button',{name:'Validando…'}).waitFor();await shot('loading');await feedback.getByText('Credenciais inválidas.',{exact:true}).waitFor();await shot('error');
  await page.locator('[data-google-login]').click();await feedback.getByText('Google indisponível neste teste.').waitFor();
  await page.locator('[data-auth-create]').click();await page.locator('[data-auth-view=register]:visible').waitFor();await privateHidden();assert.equal(await login.isVisible(),false);await shot('register');
  await page.goBack();await login.waitFor();await page.locator('[data-auth-create]').click();
  await reg.locator('[name=display_name]').fill('Pessoa Teste');await reg.locator('[name=username]').fill('pessoa@example.test');
  await reg.locator('[name=password]').fill('fixture-password-123');await reg.locator('[name=confirm_password]').fill('different-password');await reg.locator('[name=invite]').fill('invalid');
  await reg.locator('button[type=submit]').click();await feedback.getByText('As senhas não coincidem.').waitFor();assert.equal(calls.filter(x=>x.operation==='register').length,0);
  await reg.locator('[name=confirm_password]').fill('fixture-password-123');await reg.locator('button[type=submit]').click();await feedback.getByText('Convite inválido.').waitFor();
  if(width<=412){await page.setViewportSize({width,height:Math.max(320,height-300)});await reg.locator('[name=invite]').focus();await reg.locator('button[type=submit]').scrollIntoViewIfNeeded();assert.ok(await reg.locator('button[type=submit]').isVisible());await shot('reduced-viewport');await page.setViewportSize({width,height});}
  await reg.locator('[name=password]').fill('fixture-password-123');await reg.locator('[name=confirm_password]').fill('fixture-password-123');
  await reg.locator('[name=invite]').fill('fixture-invite');await reg.locator('button[type=submit]').click();await page.locator('body[data-account=signed-in]').waitFor();assert.equal(await page.locator('[data-auth-shell]').isVisible(),false);
  const last=calls.filter(x=>x.operation==='register').at(-1);assert.deepEqual(last.keys,['display_name','invite','password','username']);
  // Isolated callback fixture. Never contact Google or send real credentials.
  await page.close();const callback=await context.newPage();await callback.route('**/api/**',async route=>{const p=new URL(route.request().url()).pathname;let json={};if(p.endsWith('/auth/capabilities'))json={emailRegistration:true,passwordRecovery:false};else if(p.endsWith('/google/status'))json={enabled:true};else if(p.endsWith('/google/finish'))json={status:'invite_required',ticket:'fixture-ticket',email:'pessoa@example.test',name:'Pessoa Teste'};await route.fulfill({json});});
  await callback.goto('http://127.0.0.1:4173/studio.html');
  // Guard a direct enrollment route; then exercise the actual browser callback with a controlled provider response.
  await callback.evaluate(()=>location.hash='#google-convite');await callback.locator('[data-auth-view=login]:visible').waitFor();
  await callback.evaluate(()=>sessionStorage.setItem('avc-google-transaction-v1',JSON.stringify({state:'fixture-state',browser:'fixture-proof',expires:Date.now()+60000})));
  await callback.goto('http://127.0.0.1:4173/studio.html?avc_oauth=1&state=fixture-state&code=fixture-code');
  await callback.locator('[data-auth-view=enroll]:visible').waitFor();assert.equal(await callback.locator('[data-enroll] [name=username]').inputValue(),'pessoa@example.test');assert.equal(await callback.locator('[data-enroll] [name=username]').getAttribute('readonly'),'');assert.equal(await callback.locator('[data-private]').isVisible(),false);await callback.screenshot({path:root+'/'+tag+'-google-enroll.png',animations:'disabled',fullPage:true});await callback.close();
  assert.deepEqual(errors,[]);report.push({width,height,status:'passed',fixture:true,keyboard:'reduced viewport simulation',realGoogle:false});
 }catch(e){report.push({width,height,status:'failed',error:e.message,errors});if(!page.isClosed())await shot('failure').catch(()=>{});}
 finally{await context.close();}
}}finally{await browser.close();await fs.writeFile(root+'/report.json',JSON.stringify(report,null,2));}
console.log(JSON.stringify(report,null,2));assert.ok(report.every(x=>x.status==='passed'));
