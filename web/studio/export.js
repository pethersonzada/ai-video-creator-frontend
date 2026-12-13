import {
  AudioBufferSource, BufferTarget, StreamTarget, CanvasSource, Mp4OutputFormat, Output,
  canEncodeAudio, canEncodeVideo,
} from 'mediabunny';
import { createComposite } from './composite.js';
import { makeTimeline, mixAudio, FPS, AUDIO_RATE } from './timeline.js';

import { analyseSpeech, mouthAt, timedMouthAt } from './cinema-visemes.js';
import {BR_VOICES, planSpeech, PIPER_RETRAINED} from './voice-plan.js';
import {localProfile,assertFrameBudget,validateAdapterSpeech} from './render-resources.js';

const yieldToBrowser = () => new Promise(resolve => setTimeout(resolve, 0));

// Keep export recoverable if a browser-side voice inference stops responding.
async function predictLine(session, text, signal, voiceId) {
  signal.throwIfAborted();
  let timer;
  let onAbort;
  const interruption = new Promise((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => reject(new Error('A voz excedeu o tempo de resposta.')), 90_000);
  });
  try {
    return await Promise.race([session.predict(text), interruption]);
  } catch (error) {
    signal.throwIfAborted();
    const recovery = voiceId === 'pt_BR-edresson-low'
      ? 'Selecione Faber em Voz, duração e ambiente e tente novamente.'
      : 'Tente exportar novamente ou escolha outra voz.';
    throw new Error('Falha na narração. ' + recovery, { cause: error });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', onAbort);
  }
}

async function narrate(board, progress, signal, options) {
  const plan=planSpeech(board,options.voiceId);
  const decoder=new OfflineAudioContext(1,1,AUDIO_RATE);
  const render=async (worker, replacement)=>{
    let session;
    if(!worker){
      const {voice}=await import('./speech.js');
      session=await voice(progress,plan[0].voiceId);
    }
    const clips=[];
    for(const [index,line] of plan.entries()){
      signal.throwIfAborted();
      const voiceId=replacement??line.voiceId;
      progress(`Narrando fala ${index+1} de ${plan.length} · ${BR_VOICES.includes(voiceId)?'Kokoro':'Piper'}`);
      await yieldToBrowser();
      if(line.silence){
        clips.push({audio:new AudioBuffer({length:Math.round(line.silence*AUDIO_RATE),sampleRate:AUDIO_RATE}),timing:null});
        continue;
      }
      const started=performance.now();
      let timing=null;
      let bytes;
      if(worker){
        const result=await worker.predict({...line,voiceId},signal);
        if(worker===options.voiceAdapter)validateAdapterSpeech(result,voiceId);
        const {encodeWave}=await import('./voice-kokoro.js');
        bytes=encodeWave(result.pcm,result.rate);
        timing=result.timing;
      }else{
        const wav=await predictLine(session,line.spoken,signal,line.voiceId);
        bytes=await wav.arrayBuffer();
      }
      const audio=await decoder.decodeAudioData(bytes);
      const stats={index,voice:voiceId,
        seconds:audio.duration,ms:performance.now()-started,tokens:timing?.length??0};
      console.info('VOICE_METRICS',JSON.stringify(stats));
      options.onVoice?.(stats);
      clips.push({audio,timing});
    }
    return clips;
  };
  // Explicit trusted adapter supplied by a worker host, never from the storyboard.
  if(options.voiceAdapter){
    try{return await render(options.voiceAdapter);}
    finally{await options.voiceAdapter.close?.();}
  }
  const kokoro=BR_VOICES.includes(plan[0].voiceId);
  if(!kokoro&&plan[0].voiceId!==PIPER_RETRAINED)return render(null);
  const {startKokoro}=await import('./voice-kokoro.js');
  const worker=startKokoro();
  try{
    return await render(worker);
  }catch(error){
    signal.throwIfAborted();
    if(!kokoro||options.requireKokoro)throw error;
    console.warn('Kokoro indisponível nesta exportação:',error.message);
    progress('Kokoro indisponível · retomando todas as falas com Piper');
  }finally{
    worker.close();
  }
  const backup=startKokoro();
  try{return await render(backup,PIPER_RETRAINED);}
  finally{backup.close();}
}

export async function renderMovie(board, width, progress, signal, options={}) {
  const profile=localProfile(width,options.resourceProfile);
  const height = width * 16 / 9;
  const videoOptions = { width, height, frameRate: FPS, bitrate: width === 1080 ? 7600000 : 3800000 };
  if (!(await canEncodeVideo('avc', videoOptions)))
    throw Error('O navegador não oferece codificação H.264 nessa resolução. Tente Chrome ou Edge, ou use 720p.');
  const channels=board.version===2?2:1;
  if (!(await canEncodeAudio('aac',{sampleRate:AUDIO_RATE,numberOfChannels:channels}))) {
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
    registerAacEncoder();
  }
  signal.throwIfAborted();

  progress('Preparando voz em português');
  const speech=await narrate(board,progress,signal,options);
  const clips=speech.map(clip=>clip.audio);
  const timeline=makeTimeline(board.scenes,clips.map(clip=>clip.duration),FPS,board.timing==='audio'?undefined:board.duration,
    {extend:board.version===2});
  const totalFrames=timeline.at(-1).end;
  assertFrameBudget(totalFrames,options.maxFrames);
  const articulation=timeline.flatMap(scene=>scene.cues).map(cue=>{
    if(board.version===2)cue.speakerName=board.cast.find(person=>person.id===cue.speaker)?.name;
    if(!cue.speaker||cue.speaker==='narrator'||cue.blocking?.voice==='radio')return null;
    return {timing:speech[cue.index].timing,acoustic:analyseSpeech(clips[cue.index].getChannelData(0),AUDIO_RATE,FPS)};
  });
  speech.length=0;
  options.onTimeline?.(timeline);

  const canvas=document.createElement('canvas');
  // Full 720/1080 output and 30 unique frames/s; economy rasterizes 3D at 480
  // with full-resolution captions. High profile retains native 3D and shadow map.
  const internalWidth=profile.internalWidth;
  const rendering={economical:profile.economical,internalWidth,finish:options.finish};
  const composite=options.rendererFactory
    ? await options.rendererFactory({canvas,board,width,height,timeline,rendering})
    : createComposite(canvas,board,width,height,rendering);
  let dir, name, fileHandle, target;
  try{
    if(navigator.storage?.getDirectory){
      dir=await navigator.storage.getDirectory();
      name='video-export-'+crypto.randomUUID()+'.mp4';
      fileHandle=await dir.getFileHandle(name,{create:true});
      target=new StreamTarget(await fileHandle.createWritable(),{chunked:true,chunkSize:2**20});
    }
  }catch(error){
    if(dir&&name)await dir.removeEntry(name).catch(()=>{});
    fileHandle=undefined;target=undefined;
  }
  target??=new BufferTarget();
  console.info('EXPORT_CONFIG',JSON.stringify({width,height,internalWidth,fps:FPS,totalFrames,target:fileHandle?'OPFS':'RAM'}));
  const output=new Output({format:new Mp4OutputFormat({fastStart:fileHandle?false:'in-memory'}),target});
  const started=performance.now();
  const queueDepth=options.serialVideo?1:width===1080?2:3;
  const pending=[];
  let encodeError;
  let drawMs=0,captureMs=0,backpressureMs=0,completed=0,accepted=0;
  options.onFrames?.(0,totalFrames);
  const drain=async()=>{
    const start=performance.now();
    await pending.shift();
    backpressureMs+=performance.now()-start;
    if(encodeError)throw encodeError;
    accepted++;
    if(accepted===totalFrames||accepted%30===0)options.onFrames?.(accepted,totalFrames);
  };
  try {
    const video = new CanvasSource(canvas, { codec: 'avc', bitrate: videoOptions.bitrate, keyFrameInterval: 2, onEncoderConfig: config=>console.info('EXPORT_ENCODER',JSON.stringify(config)) });
    const audio = new AudioBufferSource({ codec: 'aac', bitrate: channels===2?160000:128000 });
    output.addVideoTrack(video, { frameRate: FPS });
    output.addAudioTrack(audio);
    await output.start();
    if(channels===2){
      const {mixDirectedAudio}=await import('./cinema-audio.js');
      await audio.add(mixDirectedAudio(clips,timeline,board.genre,metrics=>console.info('AUDIO_MASTER',JSON.stringify(metrics))));
    }else await audio.add(mixAudio(clips,timeline));
    audio.close();
    clips.length=0;
    for (const [index, scene] of timeline.entries()) {
      for (const cue of scene.cues) {
        for (let frame = cue.first; frame < cue.end; frame += 1) {
          signal.throwIfAborted();
          if (frame % 30 === 0) {
            progress(`Renderizando cena ${index + 1} de ${timeline.length} · ${Math.floor(frame / totalFrames * 100)}%`,
              frame / totalFrames);
            await yieldToBrowser();
          }
          const drawStart=performance.now();
          composite.draw(scene.action, frame / FPS,
            (frame - scene.first) / (scene.end - scene.first), cue.text, index === 0, (frame / FPS - cue.voiceStart) / (cue.voiceEnd - cue.voiceStart),
            cue.blocking, (frame - cue.first) / (cue.end - cue.first),
            articulation[cue.index]?.timing ? timedMouthAt(articulation[cue.index],frame/FPS-cue.voiceStart) :
              mouthAt(articulation[cue.index]?.acoustic,frame/FPS-cue.voiceStart));
          const encodeStart=performance.now();drawMs+=encodeStart-drawStart;
          if(encodeError)throw encodeError;
          pending.push(video.add(frame/FPS,1/FPS).catch(error=>{encodeError??=error;}));
          captureMs+=performance.now()-encodeStart;
          if(pending.length>=queueDepth)await drain();
          if(completed+1===totalFrames)while(pending.length)await drain();
          completed++;
          if(completed%150===0||completed===totalFrames){
            const elapsed=(performance.now()-started)/1000;
            console.info('EXPORT_METRICS',JSON.stringify({queueDepth,completed,totalFrames,elapsedSeconds:elapsed,framesPerSecond:completed/elapsed,drawMsPerFrame:drawMs/completed,captureAndSubmitMs:captureMs/completed,backpressureAndWriteMs:backpressureMs/completed,...composite.stats()}));
          }
        }
      }
    }
    signal.throwIfAborted();
    progress('Finalizando MP4', 1);
    video.close();
    await output.finalize();
    signal.throwIfAborted();
    if(fileHandle){
      const file=await fileHandle.getFile();
      // Snapshot to a standalone Blob before releasing the OPFS entry.
      return new Blob([await file.arrayBuffer()],{type:'video/mp4'});
    }
    return new Blob([output.target.buffer],{type:'video/mp4'});
  } catch (error) {
    await Promise.allSettled(pending);
    await output.cancel().catch(()=>{});
    throw error;
  } finally {
    composite.dispose();
    if(dir&&name)await dir.removeEntry(name).catch(()=>{});
  }
}

