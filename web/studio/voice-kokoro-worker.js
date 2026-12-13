import {env, InferenceSession, Tensor} from 'onnxruntime-web/wasm';
import createPhonemizer from '@diffusionstudio/piper-wasm/build/piper_phonemize.js';
import phonemeData from '../node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.data?url';
import phonemeWasm from '../node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.wasm?url';
import ortWasm from '../node_modules/onnxruntime-web/dist/ort-wasm.wasm?url';
import ortSimd from '../node_modules/onnxruntime-web/dist/ort-wasm-simd.wasm?url';
import {BR_VOICES,PIPER_RETRAINED,vocalPhrases} from './voice-plan.js';
import {exposeDurations,DURATION_OUTPUT} from './voice-duration-onnx.js';

export const KOKORO_BASE='https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/';
export const PIPER_BASE='https://huggingface.co/rhasspy/piper-voices/resolve/787e2bde51f316fdd6727dbe37b765f37c766413/pt/pt_BR/faber/medium/';
const PIPER_FILE='pt_BR-faber-medium.onnx';
const MODEL_FILE='onnx/model_quantized.onnx';
const files={
  [PIPER_FILE]:'75e913eb463db0b6ac7ddf68d3e4c9ac19ace36dc3b710a81039b448352b8ffc',
  [PIPER_FILE+'.json']:'6b6801319e5a70aa4d75c63343515f55d1cd671ecd1ac511586bc16216812261',
  [MODEL_FILE]:'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478',
  'tokenizer.json':'77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34',
  'voices/pf_dora.bin':'3da7b5b2d91847ebf5646f57631af6ececae3c29a89cd300f06edf9aa6cfe9ee',
  'voices/pm_alex.bin':'0175c753f59c54e7fd5a995bedef0c5ff2fb67e0043dd3dcb2ae74ec2acbeb2a',
  'voices/pm_santa.bin':'8b012db3185778afe2e45a62cbad69db73021774fe68dda634bcc748a982eede',
};
const RATE=24000;
env.wasm.numThreads=1;
env.wasm.wasmPaths={'ort-wasm.wasm':ortWasm,'ort-wasm-simd.wasm':ortSimd};
let engine,piperEngine,phonemizer;
const styles=new Map();

async function asset(path) {
  const url=(path.startsWith(PIPER_FILE)?PIPER_BASE:KOKORO_BASE)+path;
  const cache=await self.caches?.open('ai-video-creator-kokoro-v1').catch(()=>null);
  const read=async response=>{
    const bytes=await response.arrayBuffer();
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
    if(hash!==files[path])throw Error('Integridade do arquivo Kokoro inválida.');
    return bytes;
  };
  const saved=await cache?.match(url);
  if(saved){
    try{return await read(saved);}catch{await cache.delete(url);}
  }
  const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(120_000)});
  if(!response.ok)throw Error('Arquivo Kokoro indisponível.');
  const bytes=await read(response);
  await cache?.put(url,new Response(bytes)).catch(()=>{});
  return bytes;
}

async function createPhonemes(){
  const [wasmBinary,rawData]=await Promise.all([
    fetch(phonemeWasm).then(r=>r.arrayBuffer()),fetch(phonemeData).then(r=>r.arrayBuffer()),
  ]);
  let result;
  const module=await createPhonemizer({
    wasmBinary,getPreloadedPackage:()=>rawData,print:value=>{result=JSON.parse(value);},
    printErr:()=>{},
    locateFile:url=>url.endsWith('.data')?phonemeData:phonemeWasm,
  });
  return text=>{
    result=undefined;
    module.callMain(['-l','pt-br','--input',JSON.stringify([{text}]),'--espeak_data','/espeak-ng-data']);
    if(!Array.isArray(result?.phonemes))throw Error('Fonemização brasileira indisponível.');
    return result;
  };
}

async function setup(){
  phonemizer??=createPhonemes();
  const [model,vocabulary,extract]=await Promise.all([asset(MODEL_FILE),asset('tokenizer.json'),phonemizer]);
  const session=await InferenceSession.create(exposeDurations(new Uint8Array(model)),{executionProviders:['wasm']});
  const vocab=JSON.parse(new TextDecoder().decode(vocabulary)).model.vocab;
  return {session,vocab,phonemes:text=>Array.from(extract(text).phonemes.join(''))
    .filter(symbol=>symbol!=='$'&&Object.hasOwn(vocab,symbol))};
}

async function setupPiper(){
  phonemizer??=createPhonemes();
  const [model,config,extract]=await Promise.all([asset(PIPER_FILE),asset(PIPER_FILE+'.json'),phonemizer]);
  const session=await InferenceSession.create(model,{executionProviders:['wasm']});
  return {session,extract,config:JSON.parse(new TextDecoder().decode(config))};
}

async function predictPiper(line){
  piperEngine??=setupPiper();
  const {session,extract,config}=await piperEngine;
  const rate=config.audio.sample_rate;
  const gap=Math.round(line.pauseMs*rate/1000);
  const chunks=[];
  let length=0;
  for(const phrase of vocalPhrases(line.spoken,line.pauseMs)){
    const ids=BigInt64Array.from(extract(phrase).phoneme_ids,BigInt);
    const result=await session.run({
      input:new Tensor('int64',ids,[1,ids.length]),
      input_lengths:new Tensor('int64',BigInt64Array.of(BigInt(ids.length)),[1]),
      scales:new Tensor('float32',Float32Array.of(config.inference.noise_scale,
        config.inference.length_scale/line.speed,config.inference.noise_w),[3]),
    });
    chunks.push({at:length,wave:result.output.data});
    length+=result.output.data.length+gap;
  }
  const pcm=new Float32Array(length-gap);
  for(const {at,wave} of chunks)pcm.set(wave,at);
  return {pcm,timing:null,rate,voiceId:line.voiceId};
}

async function predict(line){
  const {voiceId,speed,spoken,pauseMs}=line;
  if(voiceId===PIPER_RETRAINED)return predictPiper(line);
  if(!BR_VOICES.includes(voiceId))throw Error('Voz Kokoro inválida.');
  engine??=setup();
  if(!styles.has(voiceId))styles.set(voiceId,asset('voices/'+voiceId+'.bin').then(raw=>new Float32Array(raw)));
  const [{session,vocab,phonemes},style]=await Promise.all([engine,styles.get(voiceId)]);
  const chunks=[];
  const timing=[];
  let length=0;
  for(const phrase of vocalPhrases(spoken,pauseMs)){
    const symbols=['$',...phonemes(phrase),'$'];
    if(symbols.length<3||symbols.length>500)throw Error('Fala Kokoro fora do limite de fonemas.');
    const frames=BigInt64Array.from(symbols,symbol=>BigInt(vocab[symbol]));
    const styleIndex=(symbols.length-2)*256;
    const result=await session.run({
      input_ids:new Tensor('int64',frames,[1,frames.length]),
      style:new Tensor('float32',style.subarray(styleIndex,styleIndex+256),[1,256]),
      speed:new Tensor('float32',Float32Array.of(speed),[1]),
    });
    const wave=result.waveform.data;
    const durations=result[DURATION_OUTPUT].data;
    let cursor=0;
    const speechFrames=Array.from(durations,Number);
    if(speechFrames.length!==symbols.length||speechFrames.some(t=>t<=0)||
      speechFrames.reduce((a,b)=>a+b,0)*600!==wave.length)throw Error('Alinhamento do Kokoro incompatível com a onda.');
    for(const [i,steps] of speechFrames.entries()){
      const size=steps*600;
      timing.push({symbol:symbols[i],start:(length+cursor)/RATE,end:(length+cursor+size)/RATE});
      cursor+=size;
    }
    chunks.push({at:length,wave});
    length+=wave.length+Math.round(pauseMs*RATE/1000);
  }
  const pcm=new Float32Array(length-Math.round(pauseMs*RATE/1000));
  for(const {at,wave} of chunks)pcm.set(wave,at);
  return {pcm,timing,rate:RATE,voiceId};
}

self.onmessage=async({data})=>{
  try{
    const result=await predict(data);
    self.postMessage(result,[result.pcm.buffer]);
  }catch(error){
    self.postMessage({error:error.message});
  }
};
