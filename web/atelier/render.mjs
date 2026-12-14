import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {compilePlan} from './plan.js';

const local=process.env.ATELIER_OUTPUT??'../atelier-artifacts';
const modes=process.env.ATELIER_MODE?.split(',')??['cutout','volume','hybrid'];
const width=Number(process.env.ATELIER_WIDTH??432);
const height=width*16/9;
const project=process.argv[2]??'atelier/sample.json';
const source=JSON.parse(await fs.readFile(project,'utf8'));
const name=path.basename(project,'.json');
const plan=compilePlan(source);
const stills=process.argv.includes('--stills');
// Keep detailed timer-query diagnostics opt-in. The production entrypoint disables
// per-frame queries; capture, scene, WebP and encoder settings are unchanged.
const measureGpu=process.env.ATELIER_MEASURE_GPU!=='0';
await fs.mkdir(local,{recursive:true});
const port=Number(process.env.ATELIER_PORT??4194);
const server=await createServer({server:{host:'127.0.0.1',port,strictPort:true,hmr:false,watch:null}});
await server.listen();
const args=process.env.ATELIER_GPU==='1'?
  ['--enable-unsafe-webgpu','--use-angle=vulkan','--disable-vulkan-surface','--disable-dev-shm-usage','--no-sandbox']:
  ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'];
const browser=await chromium.launch({executablePath:process.env.CINEMA_CHROMIUM,args});
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)]??null;
try{
  for(const architecture of modes){
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:'+port+'/atelier/index.html');
    await page.waitForFunction(()=>Boolean(window.Atelier));
    const options={architecture,width,height,economy:process.env.ATELIER_ECONOMY==='1',backend:process.env.ATELIER_BACKEND??'webgl'};
    const launch=await page.evaluate(([project,options])=>window.Atelier.create(project,options),[source,options]);
    assert.equal(launch.length,plan.frames);
    if(process.env.ATELIER_GPU==='1'){
      const text=JSON.stringify(launch.identification);
      assert.match(text,/nvidia|tesla/i);
      assert.doesNotMatch(text,/swiftshader|llvmpipe|lavapipe|software|fallback/i);
    }
    const vid=path.join(local,name+'-'+architecture);
    const timelineFile=path.join(path.dirname(project),name+'.voice.json');
    const speech=await fs.readFile(timelineFile,'utf8').then(JSON.parse).catch(()=>[]);
    const begun=performance.now();
    console.log(`AVC_RENDER frames_start total=${plan.frames}`);
    let child,finished;
    if(!stills){
      child=spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-framerate','30','-c:v','webp','-i','pipe:0',
        '-an','-c:v','libx264','-threads','2','-preset','veryfast','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart',vid+'-image.mp4'],
        {stdio:['pipe','ignore','inherit']});
      finished=once(child,'close');child.stdin.on('error',()=>{});
    }
    const metrics=[],saved=[];
    const keyframes=new Set(plan.shots.flatMap(shot=>[.19,.53,.81].map(t=>Math.min(shot.end-1,shot.first+Math.floor(t*(shot.end-shot.first))))));
    const frames=stills?[...keyframes]:Array.from({length:plan.frames},(_,i)=>i);
    let transferMs=0,encoderDrainMs=0;
    const feature=async(frame)=>{
      const time=frame/30;
      const clip=speech.find(s=>time>=s.first&&time<s.last);
      const mouth=clip?.mouth[Math.floor((time-clip.first)*30)]??0;
      return page.evaluate(([frame,mouth,measureGpu])=>window.atelier.render(frame,{mouth,measureGpu}),[frame,mouth,measureGpu]);
    };
    try{
      for(const f of frames){
        const from=performance.now();
        const {image,...data}=await feature(f);
        transferMs+=Math.max(0,performance.now()-from-data.poseMs-data.submitMs-data.readbackMs);
        const bytes=Buffer.from(image.split(',')[1],'base64');
        metrics.push(data);
        if(keyframes.has(f)){
          const full=vid+'-frame-'+String(f).padStart(4,'0')+'.webp';
          await fs.writeFile(full,bytes);saved.push(path.basename(full));
        }
        const then=performance.now();
        if(child&&!child.stdin.write(bytes))await once(child.stdin,'drain');
        encoderDrainMs+=performance.now()-then;
        if(metrics.length%30===0||metrics.length===frames.length)console.log(`AVC_RENDER frames_progress done=${metrics.length} total=${frames.length} elapsed_ms=${Math.round(performance.now()-begun)} drain_ms=${Math.round(encoderDrainMs)}`);
      }
      const repeat=frames[Math.floor(frames.length/3)];
      const before=(await feature(repeat)).image;
      await feature(frames.at(-1));
      assert.equal((await feature(repeat)).image,before,'Busca fora de ordem mudou os pixels');
    }finally{child?.stdin.end();}
    const flush=performance.now();
    if(finished)assert.equal((await finished)[0],0);
    const encoderFlushMs=performance.now()-flush;
    console.log(`AVC_RENDER encoder_done elapsed_ms=${Math.round(encoderFlushMs)}`);
    assert.deepEqual(errors,[]);
    const elapsedMs=performance.now()-begun;
    if(!stills){
      const total=plan.frames/30;
      const prevalidated=process.env.ATELIER_PREVALIDATED_AUDIO==='1';
      const audio=path.join(path.dirname(project),name+(prevalidated?'.m4a':'.wav'));
      const audioExists=await fs.access(audio).then(()=>true,()=>false);
      if(prevalidated)assert.ok(audioExists,'Prevalidated audio missing');
      const mux=performance.now();
      const input=audioExists?['-i',audio]:['-f','lavfi','-i','anullsrc=channel_layout=stereo:sample_rate=48000'];
      execFileSync('ffmpeg',['-v','error','-y','-i',vid+'-image.mp4',...input,'-t',String(total),
        '-map','0:v:0','-map','1:a:0','-c:v','copy',...(prevalidated?['-c:a','copy']:['-c:a','aac','-b:a','160k']),'-movflags','+faststart',vid+'.mp4']);
      const muxMs=performance.now()-mux;
      console.log(`AVC_RENDER mux_done elapsed_ms=${Math.round(muxMs)}`);
      await fs.unlink(vid+'-image.mp4');
      const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',vid+'.mp4']));
      assert.equal(Number(info.streams[0].nb_frames),plan.frames);
      assert.equal(info.streams[0].avg_frame_rate,'30/1');
      assert.equal(info.streams[0].codec_name,'h264');
      assert.equal(info.streams[1].codec_name,'aac');
      assert.ok(Math.abs(Number(info.streams[1].duration)-total)<.05);
      execFileSync('ffmpeg',['-v','error','-xerror','-i',vid+'.mp4','-f','null','-']);
      await fs.writeFile(vid+'-ffprobe.json',JSON.stringify({muxMs,info},null,2));
    }
    const report={architecture,width,height,frames:metrics.length,identification:launch.identification,elapsedMs,transferMs,
      encoderDrainMs,encoderFlushMs,poseMedianMs:median(metrics.map(m=>m.poseMs)),
      submitMedianMs:median(metrics.map(m=>m.submitMs)),readbackAndWebpMedianMs:median(metrics.map(m=>m.readbackMs)),
      rasterGpuMedianMs:measureGpu?median(metrics.map(m=>m.rasterGpuMs).filter(Number.isFinite)):null,contactMax:Math.max(...metrics.map(m=>m.contact)),
      callsMax:Math.max(...metrics.map(m=>m.calls)),trianglesMax:Math.max(...metrics.map(m=>m.triangles)),saved};
    console.log(`AVC_RENDER metrics pose_ms=${Math.round(report.poseMedianMs??0)} submit_ms=${Math.round(report.submitMedianMs??0)} readback_ms=${Math.round(report.readbackAndWebpMedianMs??0)} transfer_ms=${Math.round(report.transferMs)} drain_ms=${Math.round(report.encoderDrainMs)}`);
    await fs.writeFile(vid+(stills?'-stills':'')+'-metrics.json',JSON.stringify(report,null,2));
    console.log(JSON.stringify(report));
    await page.close();
  }
}finally{await browser.close();await server.close();}
