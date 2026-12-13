import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const output=process.env.CINEMA_OUTPUT??'../cinema-artifacts';
await fs.mkdir(output,{recursive:true});
const executablePath=process.env.CINEMA_CHROMIUM;
const renderMovie=process.argv.includes('--film');
const framesOnly=process.argv.includes('--frames');
const browser=await chromium.launch({
  ...(executablePath?{executablePath}:renderMovie&&!framesOnly?{channel:'chrome'}:{}),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--enable-precise-memory-info'],
});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const shaderErrors=[], exportLog=[];
  page.on('pageerror',error=>shaderErrors.push(error.message));
  page.on('console', msg=>{
    const line=msg.text();
    if(line.includes('THREE.WebGLProgram')||line.includes('FRAMEBUFFER_INCOMPLETE'))shaderErrors.push(line);
    if(line.startsWith('EXPORT_')){
      console.log(line);
      exportLog.push({event:line.split(' ')[0],...JSON.parse(line.slice(line.indexOf(' ')+1))});
    }
  });
  if(process.env.CINEMA_VOICE_DIR){
    const base='https://huggingface.co/diffusionstudio/piper-voices/resolve/main/pt/pt_BR/faber/medium/';
    for(const name of ['pt_BR-faber-medium.onnx','pt_BR-faber-medium.onnx.json']){
      await page.route(base+name,route=>route.fulfill({path:path.resolve(process.env.CINEMA_VOICE_DIR,name),headers:{'access-control-allow-origin':'*'}}));
    }
  }
  await page.goto('http://127.0.0.1:4173/studio.html#estudio',{waitUntil:'domcontentloaded'});
  if(!renderMovie||framesOnly){
    const result=await page.evaluate(async ()=>{
      const {validateBoard}=await import('/studio/story.js');
      const {createComposite}=await import('/studio/composite.js');
      const {default:source}=await import('/studio/cinema-o-aviso.json');
      const board=validateBoard(source);
      const shots=board.scenes.flatMap(scene=>scene.blocking);
      const result=[];
      const rawFrames=new Map();
      const none={ao:0,dof:0,bloom:0,grade:0};
      const profiles=[
        ['raw',none,false],['ao',{...none,ao:.80},false],['dof',{...none,dof:1.3},false],
        ['bloom',{...none,bloom:1},false],['grade',{...none,grade:1},false],
        ['contact',{...none,contact:0},false],['practicals',{...none,practicals:0},false],
        ['fog',{...none,fog:0},false],['cinema',{},false],['economy',{},true],
      ];
      for(const [name,finish,economical] of profiles){
        const canvas=document.createElement('canvas');
        const comp=createComposite(canvas,board,360,640,{overlays:false,economical,finish,internalWidth:economical?240:360});
        const ctx=canvas.getContext('2d');
        const draw=(i,u,speech)=>comp.draw('arrive',3+i+u,u,'',false,.5,shots[i],u,speech);
        try{
          const shotsToSave=name==='cinema'||name==='economy'?[0,1,2,3,4,5,6,7]:[0,3,5,7];
          const stills=[];
          for(const shot of shotsToSave){
            draw(shot,.53,{open:.65,width:.76});
            const pix=ctx.getImageData(0,0,360,640).data;
            if(name==='raw')rawFrames.set(shot,pix);
            const raw=rawFrames.get(shot);
            let delta=null;
            if(raw && name!=='economy'){
              let changed=0, sum=0;
              for(let i=0;i<pix.length;i+=4){
                const diff=(Math.abs(raw[i]-pix[i])+Math.abs(raw[i+1]-pix[i+1])+Math.abs(raw[i+2]-pix[i+2]))/3;
                sum+=diff;
                if(diff>3)changed++;
              }
              delta={mean:sum/(360*640),shareAboveThree:changed/(360*640)};
            }
            stills.push({shot,stats:comp.stats(),delta,data:canvas.toDataURL()});
          }
          draw(7,.43);
          const quiet=canvas.toDataURL();
          draw(7,.43,{open:.88,width:.62});
          const dialogueChanged=quiet!==canvas.toDataURL();
          draw(0,.41);
          const first=ctx.getImageData(0,0,360,640).data;
          const elapsed=[];
          const startHeap=performance.memory?.usedJSHeapSize??null;
          for(let n=0;n<5;n++){
            draw(7,.41,{open:.68,width:.8});
            ctx.getImageData(180,320,1,1);
          }
          for(let n=0;n<12;n++){
            const time=performance.now();
            draw(7,.32+n*.028,{open:.68,width:.8});
            ctx.getImageData(180,320,1,1);
            elapsed.push(performance.now()-time);
          }
          const heapDelta=startHeap===null?null:performance.memory.usedJSHeapSize-startHeap;
          draw(0,.41);
          const last=ctx.getImageData(0,0,360,640).data;
          let seekDelta=0;
          for(let i=0;i<first.length;i++)seekDelta=Math.max(seekDelta,Math.abs(first[i]-last[i]));
          elapsed.sort((a,b)=>a-b);
          result.push({name,elapsed,medianMs:(elapsed[5]+elapsed[6])/2,heapDelta,seekDelta,dialogueChanged,stills});
        } finally { comp.dispose(); }
      }
      const template=source.cast[1];
      source.cast.push({...template,id:'marinheira',name:'Marinheira',profile:'courier',suit:'#575477'},
        {...template,id:'tecnico',name:'Técnico',profile:'operator',suit:'#637546'});
      source.scenes[0].shots[0].actors.push(
        {id:'marinheira',pose:'listen',at:[-1.16,0,-.32],mood:'worry',look:'radio'},
        {id:'tecnico',pose:'stand',at:[1.12,0,-.68],mood:'focus',look:'joana'},
      );
      const larger=validateBoard(source),canvas=document.createElement('canvas');
      const comp=createComposite(canvas,larger,360,640,{economical:true,overlays:false});
      try{
        const scene=larger.scenes[0];
        comp.draw(scene.action,1,.4,scene.lines[0],false,.4,scene.blocking[0],.4);
        return {profiles:result,ensemble:{image:canvas.toDataURL(),stats:comp.stats()}};
      }finally{comp.dispose();}

    });
    for(const profile of result.profiles){
      for(const still of profile.stills){
        await fs.writeFile(`${output}/aviso-${profile.name}-${still.shot}.png`,Buffer.from(still.data.split(',')[1],'base64'));
        delete still.data;
      }
      assert.ok(profile.seekDelta<=1,`Seek ${profile.name}: ${profile.seekDelta}`);
      assert.ok(profile.dialogueChanged,`Dialogue did not change pixels in ${profile.name}`);
      if(profile.name==='cinema'||profile.name==='economy'){
        assert.ok(profile.stills.every(still=>still.stats.contactError<.08),'Contact unreachable in the sample');
      }
    }
    await fs.writeFile(`${output}/aviso-four-actors.png`,Buffer.from(result.ensemble.image.split(',')[1],'base64'));
    delete result.ensemble.image;
    assert.ok(result.ensemble.stats.framing.maxX<.88&&result.ensemble.stats.framing.maxY<.89);
    await fs.writeFile(`${output}/aviso-effects.json`,JSON.stringify(result,null,2));
    console.log('PASS: ten profiles, 48 comparison frames, four actors, repeatable seeks and acoustic mouth changes.');
  }
  if(renderMovie){
    const draft=Number(process.env.CINEMA_DRAFT_WIDTH)||0;
    const profiles=draft?[{width:draft,full:true,name:'o-aviso-draft'}]:[
      {width:720,full:true,name:'o-aviso'},
      {width:1080,full:false,name:'o-aviso-1080'},
    ];
    const reports=[];
    for(const profile of profiles){
      exportLog.length=0;
      const result=await page.evaluate(async ({width,full})=>{
        const {validateBoard}=await import('/studio/story.js');
        const {default:source}=await import('/studio/cinema-o-aviso.json');
        const {renderMovie}=await import('/studio/export.js');
        const {subtitles}=await import('/studio/subtitles.js');
        const board=validateBoard(source);
        if(!full){
          board.duration=undefined;
          const scene=board.scenes[1];
          board.scenes=[{...scene,lines:scene.lines.slice(-1),blocking:scene.blocking.slice(-1)}];
        }
        let timeline;
        const started=performance.now();
        const video=await renderMovie(board,width,()=>{},new AbortController().signal,{
          voiceId:'pt_BR-faber-medium',onTimeline:out=>{timeline=out;},
          ...(full&&{finish:{dof:.70,bloom:.46}}),
        });
        const cues=timeline.flatMap(s=>s.cues).map(({voiceStart,voiceEnd,text,speaker,speakerName,first,end})=>
          ({voiceStart,voiceEnd,text,speaker,speakerName,first,end}));
        return {url:URL.createObjectURL(video),bytes:video.size,srt:subtitles(timeline),cues,totalMs:performance.now()-started};
      },profile);
      const {url,srt,...metrics}=result;
      const download=page.waitForEvent('download');
      await page.evaluate(({url,name})=>{
        const link=document.createElement('a');link.href=url;link.download=name+'.mp4';link.click();
      },{url,name:profile.name});
      await (await download).saveAs(`${output}/${profile.name}.mp4`);
      await page.evaluate(url=>URL.revokeObjectURL(url),url);
      await fs.writeFile(`${output}/${profile.name}.srt`,srt);
      reports.push({...profile,...metrics,exportLog:[...exportLog]});
    }
    await fs.copyFile('studio/cinema-o-aviso.json',`${output}/o-aviso.storyboard.json`);
    await fs.writeFile(`${output}/aviso-export.json`,JSON.stringify(reports,null,2));
    console.log('PASS: Piper, dialogue and H.264/AAC export.');
  }
  assert.deepEqual(shaderErrors,[]);
} finally {
  await browser.close();
}
