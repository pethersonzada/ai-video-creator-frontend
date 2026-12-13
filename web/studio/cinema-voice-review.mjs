import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createServer} from 'node:http';
import path from 'node:path';
import {chromium} from 'playwright';

const output=process.env.CINEMA_OUTPUT??'../cinema-voice-artifacts';
const url=process.env.CINEMA_URL??'http://127.0.0.1:4173';
const full=process.argv.includes('--film');
const samples=process.argv.includes('--samples');
const queue=process.argv.includes('--queue');
const preflight=process.argv.includes('--preflight');
const fallback=process.argv.includes('--fallback');
const chromiumPath=process.env.CINEMA_CHROMIUM;
const kokoro='https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/';
const retrained='https://huggingface.co/rhasspy/piper-voices/resolve/787e2bde51f316fdd6727dbe37b765f37c766413/pt/pt_BR/faber/medium/';
const piper='https://huggingface.co/diffusionstudio/piper-voices/resolve/main/pt/pt_BR/faber/medium/';
const openAssetServer=async()=>{
  if(!process.env.CINEMA_KOKORO_DIR&&!process.env.CINEMA_RETRAINED_DIR)return null;
  const allow=['onnx/model_quantized.onnx','tokenizer.json','voices/pf_dora.bin','voices/pm_alex.bin','voices/pm_santa.bin'];
  const server=createServer(async(req,res)=>{
    const file=req.url.slice(1);
    const piperFile=file.startsWith('piper/');
    const name=piperFile?file.slice(6):file;
    const folder=piperFile?process.env.CINEMA_RETRAINED_DIR:process.env.CINEMA_KOKORO_DIR;
    const allowed=piperFile?['pt_BR-faber-medium.onnx','pt_BR-faber-medium.onnx.json']:allow;
    if(!folder||!allowed.includes(name)){res.writeHead(404).end();return;}
    const local=path.resolve(folder,name);
    try{
      const {size}=await fs.stat(local);
      res.writeHead(200,{'Access-Control-Allow-Origin':'*','Content-Length':size});
      createReadStream(local).pipe(res);
    }catch{res.writeHead(404).end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return server;
};
const writeData=async(name,data)=>fs.writeFile(path.join(output,name),Buffer.from(data.split(',')[1],'base64'));
await fs.mkdir(output,{recursive:true});
const assets=await openAssetServer();
const browser=await chromium.launch({
  ...(chromiumPath?{executablePath:chromiumPath}:full||preflight||queue||fallback?{channel:'chrome'}:{}),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--enable-precise-memory-info'],
});
try{
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const logs=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',msg=>{
    const line=msg.text();
    if(line.includes('THREE.WebGLProgram')||line.includes('FRAMEBUFFER_INCOMPLETE'))errors.push(line);
    if(/^(VOICE_|EXPORT_|AUDIO_)/.test(line)){
      console.log(line);
      const [event,...parts]=line.split(' ');
      logs.push({event,...JSON.parse(parts.join(' '))});
    }
  });
  if(process.env.CINEMA_KOKORO_DIR)await page.route(kokoro+'**',route=>route.fulfill({status:302,headers:{
    location:'http://127.0.0.1:'+assets.address().port+'/'+route.request().url().slice(kokoro.length),
    'Access-Control-Allow-Origin':'*',
  }}));
  if(process.env.CINEMA_RETRAINED_DIR)await page.route(retrained+'**',route=>route.fulfill({status:302,headers:{
    location:'http://127.0.0.1:'+assets.address().port+'/piper/'+route.request().url().slice(retrained.length),
    'Access-Control-Allow-Origin':'*',
  }}));
  if(process.env.CINEMA_VOICE_DIR){
    for(const name of ['pt_BR-faber-medium.onnx','pt_BR-faber-medium.onnx.json'])
      await page.route(piper+name,route=>route.fulfill({path:path.resolve(process.env.CINEMA_VOICE_DIR,name),headers:{'access-control-allow-origin':'*'}}));
  }
  if(fallback)await page.route(kokoro+'**/model_quantized.onnx',route=>route.fulfill({status:503,headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.goto(url+'/studio.html#estudio',{waitUntil:'domcontentloaded'});

  if(samples){
    const results=await page.evaluate(async()=>{
      const {startKokoro,encodeWave}=await import('/studio/voice-kokoro.js');
      const {voice}=await import('/studio/speech.js');
      const {analyseSpeech,timedMouthAt}=await import('/studio/cinema-visemes.js');
      const {validateBoard}=await import('/studio/story.js');
      const {createComposite}=await import('/studio/composite.js');
      const {default:source}=await import('/studio/cinema-o-aviso-voice.json');
      const board=validateBoard(source);
      const text='Às três da manhã, Joana ouviu a própria voz no rádio. Anselmo, larga o fusível! Então, a luz apagou. De onde veio o aviso?';
      const asURL=blob=>new Promise(resolve=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.readAsDataURL(blob);
      });
      let worker=startKokoro();
      const marks=[],speech=[];
      try{
        for(const voiceId of ['pf_dora','pm_alex','pm_santa','piper-faber-2026']){
          if(voiceId==='piper-faber-2026'){worker.close();worker=startKokoro();}
          const began=performance.now();
          const result=await worker.predict({voiceId,spoken:text,speed:1,pauseMs:0},new AbortController().signal);
          speech.push({voiceId,duration:result.pcm.length/result.rate,elapsedMs:performance.now()-began,
            heap:performance.memory?.usedJSHeapSize,tokens:result.timing?.length??0,
            url:await asURL(new Blob([encodeWave(result.pcm,result.rate)],{type:'audio/wav'}))});
          if(voiceId==='pf_dora'){
            const test={timing:result.timing,acoustic:analyseSpeech(result.pcm,result.rate,30)};
            for(const [label,pattern] of [['closed',/^[pbm]$/],['open',/^[aɑɐæ]$/],['round',/^[ouɔʊ]$/],['teeth',/^[fv]$/]]){
              const token=result.timing.find(t=>pattern.test(t.symbol)&&t.end-t.start>=.045);
              if(!token)throw Error('Visema do teste indisponível.');
              const time=(token.start+token.end)/2;
              marks.push({label,token,shape:timedMouthAt(test,time)});
            }
          }
        }
      }finally{worker.close();}
      const began=performance.now();
      const session=await voice(()=>{});
      const wav=await session.predict(text);
      const decoder=new OfflineAudioContext(1,1,48000);
      const buffer=await decoder.decodeAudioData(await wav.arrayBuffer());
      speech.push({voiceId:'piper-faber',duration:buffer.duration,elapsedMs:performance.now()-began,url:await asURL(wav)});
      const canvas=document.createElement('canvas');
      const composite=createComposite(canvas,board,405,720,{overlays:false,economical:false,internalWidth:405,finish:{dof:.32,bloom:.28}});
      const shots=[];
      const presets=[
        ['dialogue-anselmo',board.scenes[0].blocking[3],[.30,.55,.74]],
        ['reaction',board.scenes[0].blocking[2],[.12,.32,.62]],
        ['walking',board.scenes[1].blocking[0],[.22,.45,.68,.90]],
        ['fuse',board.scenes[1].blocking[2],[.24,.43,.61,.82]],
      ];
      try{
        for(const mark of marks){
          composite.draw('arrive',6,.55,'',false,.55,board.scenes[1].blocking[1],.55,mark.shape);
          mark.frame=canvas.toDataURL();
        }
        for(const [name,beat,steps] of presets){
          for(const [i,u] of steps.entries()){
            composite.draw('reach',9+u,u,'',false,u,beat,u);
            shots.push({name:name+'-'+i,stats:composite.stats(),frame:canvas.toDataURL()});
          }
          if(name==='walking'){
            composite.draw('reach',9.45,.45,'',false,.45,beat,.45);
            const before=canvas.toDataURL();
            composite.draw('reach',9.65,.65,'',false,.65,beat,.65);
            composite.draw('reach',9.45,.45,'',false,.45,beat,.45);
            if(before!==canvas.toDataURL())throw Error('Busca de caminhada divergente.');
          }
        }
      }finally{composite.dispose();}
      const quiet=timedMouthAt({timing:[{start:0,end:.2,symbol:'a'},{start:.7,end:.9,symbol:'m'}],
        acoustic:{fps:30,levels:new Float32Array(30),shapes:new Float32Array(30)}},.40);
      return {marks,speech,shots,text,quiet};
    });
    assert.equal(results.quiet,null);
    assert.equal(results.marks.find(mark=>mark.label==='closed').shape.open,0);
    assert.ok(results.marks.find(mark=>mark.label==='open').shape.open>.32);
    assert.ok(results.marks.find(mark=>mark.label==='round').shape.round>.70);
    assert.ok(results.marks.find(mark=>mark.label==='teeth').shape.teeth>.40);
    assert.ok(new Set(results.marks.map(mark=>mark.frame)).size>2);
    assert.ok(results.shots.every(s=>s.stats.contactError<.08));
    for(const audio of results.speech)await writeData(audio.voiceId+'.wav',audio.url);
    for(const mark of results.marks)await writeData('visema-'+mark.label+'.png',mark.frame);
    for(const shot of results.shots)await writeData(shot.name+'.png',shot.frame);
    await fs.writeFile(path.join(output,'vozes-browser.json'),JSON.stringify({
      text:results.text,speech:results.speech.map(({url,...other})=>other),
      marks:results.marks.map(({frame,...other})=>other),shots:results.shots.map(({frame,...other})=>other),
    },null,2));
    console.log('PASS: cinco vozes, quatro visemas ONNX, busca determinística, caminhada e contato');
  }

  const profiles=fallback?[{name:'o-aviso-fallback',width:720,kind:'fallback'}]:preflight?[
    {name:'o-aviso-dialogo',width:720,kind:'dialogue'},
    {name:'o-aviso-interacao',width:720,kind:'action'},
  ]:queue?[
    {name:'fila-serial',width:720,kind:'queue',serial:true},
    {name:'fila-limitada',width:720,kind:'queue'},
  ]:full?[
    {name:'o-aviso-v2',width:720,kind:'full'},
    {name:'o-aviso-v2-1080',width:1080,kind:'close'},
  ]:[];
  const reports=[];
  for(const profile of profiles){
    logs.length=0;
    const download=page.waitForEvent('download',{timeout:20*60_000});
    download.catch(()=>{});
    const report=await page.evaluate(async profile=>{
      const {renderMovie}=await import('/studio/export.js');
      const {validateBoard}=await import('/studio/story.js');
      const {subtitles}=await import('/studio/subtitles.js');
      const {default:source}=await import('/studio/cinema-o-aviso-voice.json');
      const board=validateBoard(source);
      const only=(scene,first,end)=>({...scene,blocking:scene.blocking.slice(first,end),lines:scene.lines.slice(first,end),shots:scene.shots.slice(first,end)});
      if(profile.kind==='dialogue')board.scenes=[only(board.scenes[0],3,4),only(board.scenes[1],1,2)];
      if(profile.kind==='action'){
        const walk=only(board.scenes[1],0,1),fuse=only(board.scenes[1],2,3);
        for(const scene of [walk,fuse]){
          scene.lines=[''];
          scene.shots=[{line:'',silence:1.7}];
        }
        board.scenes=[walk,fuse];
      }
      if(profile.kind==='close'||profile.kind==='fallback')board.scenes=[only(board.scenes[2],2,3)];
      if(profile.kind==='queue')board.scenes=[only(board.scenes[2],2,3)];
      let registry;
      const frameProgress=[];
      const began=performance.now();
      const video=await renderMovie(board,profile.width,()=>{},new AbortController().signal,{
        requireKokoro:profile.kind!=='fallback',serialVideo:profile.serial,finish:{dof:.45,bloom:.30},
        onTimeline:timeline=>{registry=timeline;},
        maxFrames:2700,onFrames:(accepted,total)=>frameProgress.push({accepted,total}),
      });
      const total=registry.at(-1).end;
      if(frameProgress[0]?.accepted!==0||frameProgress.at(-1)?.accepted!==total||frameProgress.some((row,i)=>row.total!==total||(i&&row.accepted<=frameProgress[i-1].accepted)))throw Error('Progresso do worker inválido.');
      const url=URL.createObjectURL(video);
      const link=document.createElement('a');
      link.href=url;link.download=profile.name+'.mp4';link.click();
      return {durationMs:performance.now()-began,size:video.size,frameProgress,srt:subtitles(registry),
        cues:registry.flatMap(scene=>scene.cues).filter(cue=>cue.text).map(({text,voiceStart,voiceEnd,speakerName})=>({text,voiceStart,voiceEnd,speakerName}))};
    },profile).catch(async error=>{await page.close();await download.catch(()=>{});throw error;});
    await (await download).saveAs(path.join(output,profile.name+'.mp4'));
    const {srt,...metrics}=report;
    await fs.writeFile(path.join(output,profile.name+'.srt'),srt);
    if(fallback)assert.deepEqual(logs.filter(row=>row.event==='VOICE_METRICS').map(row=>row.voice),['piper-faber-2026']);
    reports.push({...profile,...metrics,exportLog:[...logs]});
  }
  if(reports.length){
    const tag=fallback?'fallback':preflight?'preflight':queue?'queue':'film';
    await fs.writeFile(path.join(output,'voz-'+tag+'-export.json'),JSON.stringify(reports,null,2));
  }
  assert.deepEqual(errors,[]);
}finally{
  await browser.close();
  assets?.close();
}
