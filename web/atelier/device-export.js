import {AudioBufferSource,BufferTarget,CanvasSource,Mp4OutputFormat,Output,StreamTarget,canEncodeAudio,canEncodeVideo} from 'mediabunny';
import {atelierFromProduction} from './production.js';
import {createAtelier} from './player.js';
import {timeDevicePlan} from './device-timing.js';
import {startKokoro,encodeWave} from '../studio/voice-kokoro.js';
import {analyseSpeech,timedMouthAt,mouthAt} from '../studio/cinema-visemes.js';
import {mixAudio} from '../studio/timeline.js';

const RATE=48000,FPS=30,MAX=128*1024*1024;
const sleep=()=>new Promise(r=>setTimeout(r,0));
export async function exportDevice(board,progress,signal){
  if(!navigator.storage?.getDirectory)throw Error('O navegador não oferece armazenamento privado para exportação.');
  if(!await canEncodeVideo('avc',{width:720,height:1280,frameRate:30,bitrate:3800000}))
    throw Error('O navegador não oferece codificação H.264 em 720p.');
  if(!await canEncodeAudio('aac',{sampleRate:RATE,numberOfChannels:1})){
    const {registerAacEncoder}=await import('@mediabunny/aac-encoder');registerAacEncoder();
  }
  progress('Preparando síntese Kokoro');
  const plan=atelierFromProduction(board),worker=startKokoro(),clips=[],articulation=[];
  const decoder=new OfflineAudioContext(1,1,RATE);
  const original=board.scenes.flatMap(s=>s.shots);
  try{
    for(const [i,shot] of plan.shots.entries()){
      signal.throwIfAborted();progress('Narração original · '+(i+1)+'/'+plan.shots.length);
      if(!shot.caption){clips.push(new AudioBuffer({length:Math.round(shot.seconds*RATE),sampleRate:RATE}));articulation.push(null);continue;}
      const direction=original[i].voiceDirection??{};
      const result=await worker.predict({voiceId:shot.voiceId,spoken:shot.spoken??shot.caption,speed:shot.pace??1,pauseMs:direction.pauseMs??0},signal);
      if(!result.pcm?.length||!result.timing?.length||result.voiceId!==shot.voiceId)throw Error('Síntese Kokoro incompleta.');
      const clip=await decoder.decodeAudioData(encodeWave(result.pcm,result.rate));
      clips.push(clip);articulation.push({timing:result.timing,acoustic:analyseSpeech(clip.getChannelData(0),RATE,FPS)});
    }
  }finally{worker.close();}
  const timed=timeDevicePlan(plan,clips.map(c=>c.duration),board.duration);
  progress('Preparando cenário e codificador');
  const engine=await createAtelier(timed,{width:540,height:960,architecture:'hybrid',economy:true});
  const canvas=document.createElement('canvas');canvas.width=720;canvas.height=1280;
  const ctx=canvas.getContext('2d',{alpha:false});
  const timeline=engine.author.shots.map((shot,i)=>({first:shot.first,end:shot.end,stage:shot.stage,direction:{sound:'calm'},
    cues:[{index:i,text:shot.caption,first:shot.first,end:shot.end,voiceStart:shot.first/FPS+(shot.caption?.11:0),voiceEnd:shot.first/FPS+(shot.caption?.11:0)+clips[i].duration,
      blocking:{events:original[i].events??[],voice:original[i].voice}}]}));
  const root=await navigator.storage.getDirectory(),name='avc-device-'+crypto.randomUUID()+'.mp4';
  let output,handle;
  try{
    handle=await root.getFileHandle(name,{create:true});
    const writable=await handle.createWritable();
    output=new Output({format:new Mp4OutputFormat({fastStart:false}),target:new StreamTarget(writable,{chunked:true,chunkSize:2**20})});
    const video=new CanvasSource(canvas,{codec:'avc',bitrate:3800000,keyFrameInterval:2});
    const audio=new AudioBufferSource({codec:'aac',bitrate:128000});
    output.addVideoTrack(video,{frameRate:FPS});output.addAudioTrack(audio);
    await output.start();
    await audio.add(mixAudio(clips,timeline));audio.close();
    clips.length=0;
    for(const [i,shot] of engine.author.shots.entries()){
      const cue=timeline[i].cues[0];
      for(let f=shot.first;f<shot.end;f++){
        signal.throwIfAborted();
        const t=f/FPS-cue.voiceStart;
        const a=articulation[i],mouth=a?(timedMouthAt(a,t)??mouthAt(a.acoustic,t)):null;
        engine.render(f,{capture:false,mouth:mouth?.open??0});
        ctx.drawImage(engine.canvas,0,0,720,1280);
        if(shot.caption&&t>=0&&f/FPS<=cue.voiceEnd){
          ctx.font='600 32px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
          const words=shot.caption.split(/\s+/),lines=[];let line='';
          for(const word of words){const next=(line+' '+word).trim();if(line&&ctx.measureText(next).width>620){lines.push(line);line=word;}else line=next;}
          if(line)lines.push(line);
          ctx.lineWidth=7;ctx.lineJoin='round';ctx.strokeStyle='#141820';ctx.fillStyle='#fff7e8';
          lines.forEach((s,j)=>{const y=1120+(j-(lines.length-1)/2)*39;ctx.strokeText(s,360,y,650);ctx.fillText(s,360,y,650);});
        }
        await video.add(f/FPS,1/FPS);
        if(f%30===0){progress('Renderização · '+Math.round(f/engine.length*100)+'%');await sleep();}
      }
    }
    signal.throwIfAborted();video.close();await output.finalize();
    const file=await handle.getFile();
    if(!file.size||file.size>MAX)throw Error('MP4 fora do limite de armazenamento.');
    const stamp=seconds=>{
      const ms=Math.round(seconds*1000),pad=(n,l=2)=>String(n).padStart(l,'0');
      return pad(Math.floor(ms/3600000))+':'+pad(Math.floor(ms/60000)%60)+':'+pad(Math.floor(ms/1000)%60)+','+pad(ms%1000,3);
    };
    const srt=timeline.flatMap(s=>s.cues).filter(c=>c.text).map((c,i)=>(i+1)+'\n'+stamp(c.voiceStart)+' --> '+stamp(c.voiceEnd)+'\n'+c.text+'\n').join('\n');
    return {file,srt,frames:engine.length,release:()=>root.removeEntry(name)};
  }catch(e){await output?.cancel().catch(()=>{});await root.removeEntry(name).catch(()=>{});throw e;}
  finally{engine.dispose();}
}
