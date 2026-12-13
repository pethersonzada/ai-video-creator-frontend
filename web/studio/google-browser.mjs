import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let state,proof,linked=false,flow='login';
 const local='http://127.0.0.1:4173';
 await page.route('https://accounts.google.com/o/oauth2/v2/auth?**',r=>r.fulfill({status:302,headers:{location:local+'/oauth-google.html?state='+state+'&code=test-code'}}));
 await page.route('https://137-131-243-114.sslip.io/api/**',async r=>{
  const req=r.request(),path=new URL(req.url()).pathname,body=req.postDataJSON?.(),headers={'access-control-allow-origin':local,'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,content-type','cache-control':'no-store'};
  if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
  let data={ok:true};
  if(path.endsWith('/google/status'))data={enabled:true};
  else if(path.endsWith('/google/start')||path.endsWith('/google/link')){
    if(path.endsWith('/link')){assert.equal(req.headers().authorization,'Bearer local-test-session');assert.equal(body.password,'test password 12345');flow='link'}
    proof=body.browser;state='state-test-'+Math.random().toString(36).slice(2);data={state,url:'https://accounts.google.com/o/oauth2/v2/auth?state='+state};
  }else if(path.endsWith('/google/finish')){
    assert.equal(body.browser,proof);assert.equal(body.state,state);assert.equal(body.code,'test-code');
    if(flow==='link'){linked=true;data={status:'authenticated',username:'alice',admin:true,token:'google-test-session'}}
    else data={status:'invite_required',ticket:'enroll-ticket',name:'Google Test',email:'test@example.invalid'};
  }else if(path.endsWith('/google/enroll')){
    assert.equal(body.browser,proof);assert.equal(body.ticket,'enroll-ticket');assert.equal(body.invite,'test-invite');
    linked=true;data={status:'authenticated',username:'newuser',admin:false,token:'google-test-session'};
  }else if(path.endsWith('/auth/login')){linked=false;data={username:'alice',admin:true,token:'local-test-session'}}
  else if(path.endsWith('/google/profile')){assert.match(req.headers().authorization,/Bearer (local|google)-test-session/);data={linked,name:'Google Test',email:'test@example.invalid',picture:''}}
  else if(path.endsWith('/google/unlink')){assert.equal(body.password,'test password 12345');linked=false;data={status:'authenticated',username:'alice',admin:true,token:'local-test-session'}}
  return r.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.goto(local+'/studio.html',{waitUntil:'networkidle'});
 await page.locator('[data-settings]').click();
 await page.locator('[data-google-login]').click();
 await page.locator('[data-enroll]').waitFor();
 assert.equal(new URL(page.url()).pathname,'/studio.html');assert.equal(new URL(page.url()).search,'');
 await page.locator('[data-enroll] [name=username]').fill('newuser');
 await page.locator('[data-enroll] [name=password]').fill('test password 12345');
 await page.locator('[data-enroll] [name=invite]').fill('test-invite');
 await page.locator('[data-enroll] button[type=submit]').click();
 await page.locator('[data-google-private]').waitFor();
 assert.match(await page.locator('[data-identity]').innerText(),/newuser/);
 await page.locator('[data-logout]').click();await page.locator('[data-login]').waitFor();
 await page.locator('[data-login] [name=username]').fill('alice');
 await page.locator('[data-login] [name=password]').fill('test password 12345');
 await page.locator('[data-login] button').click();
 await page.locator('[data-google-confirm]').waitFor();
 await page.locator('[data-google-confirm] input').fill('test password 12345');
 await page.locator('[data-google-link]').click();
 await page.getByRole('button',{name:'Desvincular Google'}).waitFor();
 await page.locator('[data-google-confirm] input').fill('test password 12345');
 await page.locator('[data-google-link]').click();
 await page.getByRole('button',{name:'Vincular Google',exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>!Object.values(sessionStorage).some(x=>/test-session|test-code|enroll-ticket/.test(x))),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 assert.deepEqual(errors,[]);console.log('PASS: simulated mobile OAuth redirect, invitation enrollment, linking and unlinking; no tokens in browser storage.');
}finally{await browser.close()}
