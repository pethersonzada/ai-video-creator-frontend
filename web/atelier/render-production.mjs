// Trusted worker entrypoint: no provider calls, no shell, no sample or silent fallback.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {atelierFromProduction} from './production.js';
import {compilePlan} from './plan.js';

const [boardArg,outputArg,assetsArg,profile,mode]=process.argv.slice(2);
const voiceOnly=mode==='--voice-only'&&process.env.GITHUB_ACTIONS==='true';
if(mode&&!voiceOnly)throw Error('Invalid mode');
if(!boardArg||!outputArg||!assetsArg||!['economy-720','cinema-720','cinema-1080'].includes(profile))
  throw Error('Usage: render-production.mjs BOARD_JSON OUTPUT_MP4 LOCAL_ASSETS PROFILE');
const web=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=path.resolve(outputArg);
if(path.extname(output)!=='.mp4')throw Error('Invalid output');
const raw=await fs.readFile(path.resolve(boardArg));
if(raw.length>96_000)throw Error('Board exceeds limit');
const board=JSON.parse(raw);
const plan=atelierFromProduction(board);
const captions=plan.shots.filter(s=>s.caption).map(s=>s.caption);
if(!captions.length)throw Error('No narration');
const dir=await fs.mkdtemp(path.join(path.dirname(output),'.atelier-'));
const mark=(phase,started)=>console.log(`AVC_RENDER ${phase} elapsed_ms=${Math.round(performance.now()-started)}`);
const audioCodes=new Set(["voice_setup","voice_phonemes","voice_tokens","voice_inference","voice_alignment","voice_infer","voice_resample","voice_normalize","normalize_input","normalize_filter","normalize_energy","normalize_gain","normalize_output","normalize_peak","master_mix","master_normalize","wave_write","wave_peak","voice_timeline","audio_frame_count","audio_source_format","audio_source_peak","audio_encode","audio_probe","audio_decode","audio_encoded_format","audio_encoded_duration","audio_decoded_length","audio_encoded_metrics","audio_peak","audio_fidelity","audio_report","audio_child","audio_timeout","audio_contract","voice_child","voice_timeout","voice_output","voice_assets","render_child","render_output","audio_mux"]);
const kinds=new Set(["ValueError","TypeError","IndexError","KeyError","RuntimeError","OSError","FileNotFoundError","TimeoutExpired","CalledProcessError","FloatingPointError","OverflowError","InvalidArgument","Fail","RuntimeException","AssertionError","AudioFailure","Unknown"]);
const emit=(code,kind='Unknown',shot=-1,attempt=0)=>console.log(`AVC_AUDIO_ERROR code=${audioCodes.has(code)?code:'audio_contract'} kind=${kinds.has(kind)?kind:'Unknown'} shot=${shot} attempt=${attempt}`);
let stage='voice_assets',reported=false;
const run=(exe,args,options={})=>{
  const r=spawnSync(exe,args,{cwd:web,stdio:['ignore','pipe','pipe'],timeout:1_600_000,maxBuffer:8*1024*1024,...options});
  for(const line of String(r.stdout??'').split(/\r?\n/)){
    const m=/^AVC_AUDIO_(ERROR|RETRY) code=([a-z_]+) kind=([A-Za-z]+) shot=(-1|[0-9]{1,3}) attempt=([0-3])$/.exec(line);
    if(m&&audioCodes.has(m[2])&&kinds.has(m[3])&&Number(m[4])<=127){
      console.log(line);if(m[1]==='ERROR')reported=true;
    }
  }
  if(r.error||r.status!==0){
    if(!reported){emit(r.error?.code==='ETIMEDOUT'?(stage==='voice_child'?'voice_timeout':'audio_timeout'):stage);reported=true;}
    throw Error('Local stage failed');
  }
  return r.stdout;
};
try{
  const initial=path.join(dir,'production.json');
  const timed=path.join(dir,'timed');
  await fs.writeFile(initial,JSON.stringify(plan),{mode:0o600});
  const assets=path.resolve(assetsArg);
  // Weights must have been installed and checked out of band; never fetch per-user URLs.
  const {createHash}=await import('node:crypto');
  const hashes={
    'onnx/model.onnx':'8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb',
    'tokenizer.json':'77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34',
    'voices/pf_dora.bin':'3da7b5b2d91847ebf5646f57631af6ececae3c29a89cd300f06edf9aa6cfe9ee',
    'voices/pm_alex.bin':'0175c753f59c54e7fd5a995bedef0c5ff2fb67e0043dd3dcb2ae74ec2acbeb2a',
    'voices/pm_santa.bin':'8b012db3185778afe2e45a62cbad69db73021774fe68dda634bcc748a982eede',
  };
  for(const [name,sha] of Object.entries(hashes)){
    const data=await fs.readFile(path.join(assets,'kokoro',name));
    assert.equal(createHash('sha256').update(data).digest('hex'),sha,'Voice asset integrity');
  }
  const voiceStart=performance.now();
  mark('voice_start',voiceStart);
  stage='voice_child';
  run(process.env.AVC_ATELIER_PYTHON||'python3',[path.join(web,'../atelier-tools/audio.py'),'--assets',assets,'--out',timed,initial]);
  stage='voice_timeline';
  const timedPlan=JSON.parse(await fs.readFile(path.join(timed,'production.json'),'utf8'));
  assert.deepEqual(timedPlan.shots.map(s=>s.caption),plan.shots.map(s=>s.caption),'Narration changed');
  const compiled=compilePlan(timedPlan);
  assert.ok(compiled.frames>0&&compiled.frames<=2700,'Frame limit');
  const stamps=JSON.parse(await fs.readFile(path.join(timed,'production.voice.json'),'utf8'));
  assert.equal(stamps.length,captions.length);
  assert.ok(stamps.every(s=>s.last>s.first&&Array.isArray(s.mouth)&&s.mouth.length>0));
  const wav=await fs.stat(path.join(timed,'production.wav'));
  assert.ok(wav.size>44);
  // Encode the original PCM before rasterization; no later lossy re-encode.
  run(process.env.AVC_ATELIER_PYTHON||'python3',[path.join(web,'../atelier-tools/audio_timeline.py'),initial,path.join(timed,'production.json'),String(compiled.frames)]);
  stage='audio_child';
  const audioStart=performance.now();
  const checkedAudio=path.join(timed,'production.m4a');
  const audioReport=JSON.parse(run(process.env.AVC_ATELIER_PYTHON||'python3',[path.join(web,'../atelier-tools/audio_preflight.py'),path.join(timed,'production.wav'),checkedAudio,String(compiled.frames)]).toString().trim().split('\n').at(-1));
  const {source_sha256,encoded_sha256,...safeAudioMetrics}=audioReport;
  console.log('AVC_AUDIO '+JSON.stringify(safeAudioMetrics));
  mark('audio_preflight_done',audioStart);
  mark('voice_done',voiceStart);
  if(voiceOnly){
    const evidence=output+'.voice-check';
    await fs.mkdir(evidence,{mode:0o700});
    for(const name of ['production.json','production.voice.json','production.wav','production.srt','production.m4a'])await fs.copyFile(path.join(timed,name),path.join(evidence,name));
    await fs.writeFile(path.join(evidence,'report.json'),JSON.stringify({...audioReport,frames:compiled.frames,captions:captions.length,elapsedMs:Math.round(performance.now()-voiceStart)})+'\n',{mode:0o600});
    console.log('AVC_VOICE_GATE PASS');
  } else {
  stage='render_child';
  const target=path.join(dir,'movie');
  const width=profile==='cinema-1080'?1080:720;
  const renderStart=performance.now();
  mark('render_start',renderStart);
  run(process.execPath,[path.join(web,'atelier/render.mjs'),path.join(timed,'production.json')],{
    stdio:['ignore','inherit','ignore'],
    env:{...process.env,ATELIER_OUTPUT:target,ATELIER_MODE:'hybrid',ATELIER_WIDTH:String(width),
      ATELIER_ECONOMY:profile==='economy-720'?'1':'0',ATELIER_BACKEND:'webgl',ATELIER_GPU:'0',ATELIER_MEASURE_GPU:'0',ATELIER_PREVALIDATED_AUDIO:'1'}
  });
  mark('render_done',renderStart);
  stage='render_output';
  const verifyStart=performance.now();
  const movie=path.join(target,'production-hybrid.mp4');
  const srt=path.join(timed,'production.srt');
  const probe=JSON.parse(run('ffprobe',['-v','error','-count_frames','-show_streams','-of','json',movie]));
  const video=probe.streams.find(s=>s.codec_type==='video'), audio=probe.streams.find(s=>s.codec_type==='audio');
  assert.equal(probe.streams.length,2);
  assert.equal(video.codec_name,'h264');assert.equal(audio.codec_name,'aac');
  assert.equal(Number(video.nb_read_frames),compiled.frames);
  assert.equal(video.width,width);assert.equal(video.height,width*16/9);
  assert.equal(video.r_frame_rate,'30/1');assert.equal(audio.sample_rate,'48000');
  assert.ok(Math.abs(Number(video.duration)-Number(audio.duration))<=.065);
  run('ffmpeg',['-nostdin','-v','error','-xerror','-i',movie,'-f','null','-']);
  assert.ok((await fs.stat(movie)).size<=128*1024*1024);
  const audioDigest=file=>run('ffmpeg',['-nostdin','-v','error','-i',file,'-map','0:a:0','-c','copy','-f','hash','-hash','sha256','-']).toString().trim();
  stage='audio_mux';
  assert.equal(audioDigest(movie),audioDigest(checkedAudio),'Mux changed validated audio packets');
  stage='render_output';
  const subtitle=await fs.readFile(srt,'utf8');
  for(const caption of captions)assert.ok(subtitle.includes(caption),'Subtitle content missing');
  const dstSrt=output.slice(0,-4)+'.srt';
  await fs.chmod(movie,0o600);await fs.chmod(srt,0o600);
  // The ledger does independent verification and exposes results only after completion.
  await fs.rename(srt,dstSrt);
  try{await fs.rename(movie,output);}catch(e){await fs.unlink(dstSrt).catch(()=>{});throw e;}
  mark('verify_done',verifyStart);
  console.log(JSON.stringify({frames:compiled.frames,voice:'kokoro',captions:captions.length}));
  }
}catch(e){
  if(!reported)emit(stage,kinds.has(e?.name)?e.name:'Unknown');
  process.exitCode=1;
}finally{await fs.rm(dir,{recursive:true,force:true});}
