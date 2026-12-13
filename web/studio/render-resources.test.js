import test from 'node:test';
import assert from 'node:assert/strict';
import {localProfile,selectResources,assertFrameBudget,validateAdapterSpeech} from './render-resources.js';

test('preserves default economy and 1080 profiles; allows explicit cinematic 720',()=>{
  assert.equal(localProfile(720).internalWidth,480);
  assert.equal(localProfile(1080).internalWidth,1080);
  assert.equal(localProfile(720,'cinema-720').economical,false);
  assert.throws(()=>localProfile(720,'cinema-1080'));
});
test('does not send work to unapproved or research-only remote infrastructure',()=>{
  const remote={authorized:true,private:true,zeroCost:true,ready:true,withinQuota:true,
    commercialAllowed:true,renderProfiles:['economy-720'],voiceVerified:true};
  assert.deepEqual(selectResources({remote}),{profile:'economy-720',render:'unavailable',voice:'unavailable'});
  for(const key of ['authorized','private','zeroCost','ready','withinQuota','commercialAllowed']){
    assert.equal(selectResources({remoteOptIn:true,remote:{...remote,[key]:false}}).render,'unavailable');
  }
  assert.deepEqual(selectResources({remoteOptIn:true,remote}),{profile:'economy-720',render:'remote',voice:'remote'});
  assert.equal(selectResources({remoteOptIn:true,remote,local:{profiles:['economy-720'],voiceVerified:true}}).render,'local');
});
test('bounded frames fail closed before render allocation',()=>{
  assert.doesNotThrow(()=>assertFrameBudget(90,90));
  for(const bad of [0,-1,NaN,Infinity,2701])assert.throws(()=>assertFrameBudget(90,bad));
  assert.throws(()=>assertFrameBudget(91,90));
  assert.throws(()=>assertFrameBudget(NaN));
});
test('trusted voice adapter must preserve voice, finite PCM and monotonic timing',()=>{
  const valid={voiceId:'pf_dora',rate:24000,pcm:new Float32Array(24000),timing:[{symbol:'a',start:0,end:.5},{symbol:'m',start:.5,end:.7}]};
  assert.equal(validateAdapterSpeech(valid,'pf_dora'),valid);
  assert.throws(()=>validateAdapterSpeech(valid,'pm_alex'));
  assert.throws(()=>validateAdapterSpeech({...valid,pcm:Float32Array.of(NaN)},'pf_dora'));
  assert.throws(()=>validateAdapterSpeech({...valid,timing:[{symbol:'a',start:.9,end:1.1}]},'pf_dora'));
  assert.throws(()=>validateAdapterSpeech({...valid,timing:[{symbol:'a',start:0,end:.6},{symbol:'m',start:.5,end:.7}]},'pf_dora'));
});
