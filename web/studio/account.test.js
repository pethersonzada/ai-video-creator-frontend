import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountClient} from './account.js';
test('session only in memory, logout revocation and no credential fallback',async()=>{
 const calls=[];
 const fetcher=async(url,options)=>{calls.push({url:String(url),options});return {ok:true,json:async()=>String(url).endsWith('/login')?{token:'session-test',username:'alice',admin:false}:{ok:true}}};
 const a=createAccountClient('https://example.com',fetcher),b=createAccountClient('https://example.com',fetcher);
 await assert.rejects(a.api('/api/projects'));
 assert.deepEqual(await a.authenticate('login',{username:'alice',password:'fake password'}),{username:'alice',admin:false});
 await a.api('/api/ai/providers/groq',{key:'fake key'});
 assert.equal(calls.at(-1).options.headers.Authorization,'Bearer session-test');
 assert.equal(calls.at(-1).options.cache,'no-store');
 assert.equal(calls.at(-1).options.redirect,'error');
 await assert.rejects(b.api('/api/projects'));
 await a.logout();
 assert.equal(calls.at(-1).url,'https://example.com/api/auth/logout');
 await assert.rejects(a.api('/api/projects'));
 assert.throws(()=>createAccountClient('http://example.com',fetcher));
});
test('expired session is cleared',async()=>{
 const client=createAccountClient('https://example.com',async(url)=>String(url).endsWith('/login')?{ok:true,json:async()=>({token:'test',username:'alice'})}:{ok:false,status:401,json:async()=>({detail:'expired'})});
 await client.authenticate('login',{});
 await assert.rejects(client.api('/api/projects'));
 assert.equal(client.hasSession(),false);
});

test('session cannot be sent to another origin or non-API path',async()=>{const c=createAccountClient('https://example.com',async()=>{throw Error('network must not be called')});await assert.rejects(c.api('//evil.invalid/api/test'),/Rota/);await assert.rejects(c.api('/api/../other'),/Rota/);});

test('native vault persists and restores a session; expired tokens are removed without clearing pending OAuth',async()=>{
 const token='a'.repeat(43);let stored=null,cleared=0,oauthCleared=0,expired=false;
 const vault={saveSession:async v=>{stored=v},readSession:async()=>stored,clearStoredSession:async()=>{stored=null;cleared++},clearSession:async()=>{stored=null;oauthCleared++}};
 const fetcher=async(url,options)=>{
  if(url.pathname.endsWith('/login'))return {ok:true,json:async()=>({token,username:'fixture',admin:false})};
  assert.equal(options.headers.Authorization,'Bearer '+token);
  if(expired)return {ok:false,status:401,json:async()=>({detail:'Sessão expirada.'})};
  return {ok:true,json:async()=>({username:'fixture',admin:false})};
 };
 const a=createAccountClient('https://example.com',fetcher,vault);
 await a.authenticate('login',{});await a.persist();assert.deepEqual(stored,{token});
 const b=createAccountClient('https://example.com',fetcher,vault);
 assert.equal((await b.restore()).username,'fixture');assert.equal(b.hasSession(),true);
 expired=true;
 const c=createAccountClient('https://example.com',fetcher,vault);
 await assert.rejects(c.restore(),/Sessão expirada/);
 assert.equal(c.hasSession(),false);assert.equal(stored,null);assert.ok(cleared>=1);assert.equal(oauthCleared,0);
});

test('public capability requests survive session restore but protected and OAuth requests retain epoch checks',async()=>{
 const pending=new Map(),token='a'.repeat(43);
 const vault={readSession:async()=>({token}),clearStoredSession:async()=>{}};
 const fetcher=async(url)=>{
  if(url.pathname==='/api/auth/status')return {ok:true,json:async()=>({username:'fixture'})};
  return new Promise(resolve=>pending.set(url.pathname,resolve));
 };
 const c=createAccountClient('https://example.com',fetcher,vault);
 const capabilities=c.api('/api/auth/capabilities',undefined,false);
 const google=c.api('/api/auth/google/status',undefined,false);
 const oauth=c.api('/api/auth/google/start',{browser:'fixture'},false);
 const rejected=assert.rejects(oauth,/Sessão alterada/);
 await c.restore();
 pending.get('/api/auth/capabilities')({ok:true,json:async()=>({emailRegistration:true})});
 pending.get('/api/auth/google/status')({ok:true,json:async()=>({enabled:true})});
 pending.get('/api/auth/google/start')({ok:true,json:async()=>({state:'fixture'})});
 assert.equal((await capabilities).emailRegistration,true);
 assert.equal((await google).enabled,true);
 await rejected;
 const projects=c.api('/api/projects');
 const stale=assert.rejects(projects,/Sessão alterada/);
 c.accept({token:'b'.repeat(43),username:'fixture'});
 pending.get('/api/projects')({ok:true,json:async()=>[]});
 await stale;
});
