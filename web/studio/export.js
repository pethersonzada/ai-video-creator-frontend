import {
  AudioBufferSource, BufferTarget, StreamTarget, CanvasSource, Mp4OutputFormat, Output,
  canEncodeAudio, canEncodeVideo,
} from 'mediabunny';
import { createComposite } from './composite.js';
import { makeTimeline, mixAudio, FPS, AUDIO_RATE } from './timeline.js';

import { analyseSpeech, mouthAt } from './cinema-visemes.js';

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

export async function renderMovie(board, width, progress, signal, options={}) {
  const height = width * 16 / 9;
  const videoOptions = { width, height, frameRate: FPS, bitrate: width === 1080 ? 7600000 : 3800000 };
  if (!(await canEncodeVideo('avc', videoOptions)))
    throw Error('O navegador não oferece codificação H.264 nessa resolução. Tente Chrome ou Edge, ou use 720p.');
  if (!(await canEncodeAudio('aac', { sampleRate: AUDIO_RATE, numberOfChannels: 1 }))) {
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
    registerAacEncoder();
  }
  signal.throwIfAborted();

  progress('Preparando voz em português');
  const { voice } = await import('./speech.js');
  const session = await voice(progress,options.voiceId);
  const texts = board.scenes.flatMap(scene => scene.lines);
  const clips = [];
  const decoder = new OfflineAudioContext(1, 1, AUDIO_RATE);
  for (const [index, text] of texts.entries()) {
    signal.throwIfAborted();
    progress(`Narrando fala ${index + 1} de ${texts.length}`);
    await yieldToBrowser();
    const wav = await predictLine(session, text, signal, options.voiceId);
    clips.push(await decoder.decodeAudioData(await wav.arrayBuffer()));
  }
  const timeline = makeTimeline(board.scenes, clips.map(clip => clip.duration), FPS, board.duration);
  const totalFrames = timeline.at(-1).end;
  const articulation = timeline.flatMap(scene=>scene.cues).map(cue=>{
    if(board.version===2)cue.speakerName=board.cast.find(person=>person.id===cue.speaker)?.name;
    if(!cue.speaker || cue.speaker==='narrator' || cue.blocking?.voice==='radio')return null;
    return analyseSpeech(clips[cue.index].getChannelData(0),AUDIO_RATE,FPS);
  });
  options.onTimeline?.(timeline);

  const canvas=document.createElement('canvas');
  // Full 720/1080 output and 30 unique frames/s; economy rasterizes 3D at 480
  // with full-resolution captions. High profile retains native 3D and shadow map.
  const internalWidth=width===720?480:width;
  const composite=createComposite(canvas,board,width,height,{economical:width===720,internalWidth,finish:options.finish});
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
  const started=performance.now();let drawMs=0,captureMs=0,backpressureMs=0,completed=0;
  try {
    const video = new CanvasSource(canvas, { codec: 'avc', bitrate: videoOptions.bitrate, keyFrameInterval: 2, onEncoderConfig: config=>console.info('EXPORT_ENCODER',JSON.stringify(config)) });
    const audio = new AudioBufferSource({ codec: 'aac', bitrate: 128000 });
    output.addVideoTrack(video, { frameRate: FPS });
    output.addAudioTrack(audio);
    await output.start();
    await audio.add(mixAudio(clips, timeline));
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
            mouthAt(articulation[cue.index],frame/FPS-cue.voiceStart));
          const encodeStart=performance.now();drawMs+=encodeStart-drawStart;
          const submitted=video.add(frame/FPS,1/FPS);
          const queued=performance.now();
          await submitted;
          captureMs+=queued-encodeStart;
          backpressureMs+=performance.now()-queued;
          completed++;
          if(completed%150===0||completed===totalFrames){
            const elapsed=(performance.now()-started)/1000;
            console.info('EXPORT_METRICS',JSON.stringify({completed,totalFrames,elapsedSeconds:elapsed,framesPerSecond:completed/elapsed,drawMsPerFrame:drawMs/completed,captureAndSubmitMs:captureMs/completed,backpressureAndWriteMs:backpressureMs/completed,...composite.stats()}));
          }
        }
      }
    }
    signal.throwIfAborted();
    progress('Finalizando MP4', 1);
    video.close();
    await output.finalize();
    if(fileHandle){
      const file=await fileHandle.getFile();
      // Snapshot to a standalone Blob before releasing the OPFS entry.
      return new Blob([await file.arrayBuffer()],{type:'video/mp4'});
    }
    return new Blob([output.target.buffer],{type:'video/mp4'});
  } catch (error) {
    await output.cancel().catch(()=>{});
    throw error;
  } finally {
    composite.dispose();
    if(dir&&name)await dir.removeEntry(name).catch(()=>{});
  }
}

