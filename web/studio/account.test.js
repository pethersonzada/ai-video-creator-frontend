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
