// Internal capability policy. No network, no device fingerprint, no UI changes.
export const PROFILES=Object.freeze({
  'economy-720':Object.freeze({width:720,internalWidth:480,economical:true}),
  'cinema-720':Object.freeze({width:720,internalWidth:720,economical:false}),
  'cinema-1080':Object.freeze({width:1080,internalWidth:1080,economical:false}),
});

export function localProfile(width, requested) {
  const key=requested??(width===720?'economy-720':'cinema-1080');
  if(!Object.hasOwn(PROFILES,key)||PROFILES[key].width!==width)throw Error('Perfil de renderização incompatível.');
  return PROFILES[key];
}

// Caller supplies results from actual workload checks, not just API presence.
export function selectResources({requested='auto',local={},remote={},remoteOptIn=false,voice='auto'}={}) {
  const profile=requested==='auto'?'economy-720':requested;
  if(!Object.hasOwn(PROFILES,profile)||!['auto','local','remote'].includes(voice))throw Error('Recursos inválidos.');
  const remoteOK=remoteOptIn===true&&remote.authorized===true&&remote.private===true&&
    remote.zeroCost===true&&remote.ready===true&&remote.withinQuota===true&&remote.commercialAllowed===true;
  const localOK=local.profiles?.includes(profile)===true;
  const remoteRender=remoteOK&&remote.renderProfiles?.includes(profile)===true;
  const render=localOK?'local':remoteRender?'remote':'unavailable';
  const remoteVoice=remoteOK&&remote.voiceVerified===true;
  const localVoice=local.voiceVerified===true;
  const voiceRoute=voice==='remote'?(remoteVoice?'remote':'unavailable'):
    voice==='local'?(localVoice?'local':'unavailable'):
    localVoice?'local':remoteVoice?'remote':'unavailable';
  return {profile,render,voice:voiceRoute};
}

export function assertFrameBudget(total, budget) {
  if(!Number.isSafeInteger(total)||total<1)throw Error('Quantidade de quadros inválida.');
  if(budget===undefined)return;
  if(!Number.isSafeInteger(budget)||budget<1||budget>2700||total>budget)
    throw Error('Limite de quadros do worker excedido.');
}

export function validateAdapterSpeech(result, expectedVoice) {
  if(!result||!(result.pcm instanceof Float32Array)||!Number.isInteger(result.rate)||
     result.rate<8000||result.rate>48000||result.pcm.length<1||
     result.pcm.length>result.rate*30||result.voiceId!==expectedVoice)
    throw Error('Resposta de voz do worker inválida.');
  for(const sample of result.pcm)if(!Number.isFinite(sample)||Math.abs(sample)>1.05)throw Error('PCM do worker inválido.');
  if(result.timing!=null){
    if(!Array.isArray(result.timing)||result.timing.length>1500)throw Error('Visemas do worker inválidos.');
    let last=0;
    for(const token of result.timing){
      if(typeof token?.symbol!=='string'||token.symbol.length>16||
         !Number.isFinite(token.start)||!Number.isFinite(token.end)||
         token.start<last-.000001||token.end<=token.start||token.end>result.pcm.length/result.rate+.000001)
        throw Error('Visemas do worker inválidos.');
      last=token.end;
    }
  }
  return result;
}
