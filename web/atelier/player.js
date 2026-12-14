import * as T from 'three';
import {compilePlan,locate,smooth} from './plan.js';
import {makeInkActor} from './ink.js';
import {createStage,createProp,groundShadow} from './stages.js';
import {loadVolume} from './volume.js';
import sample from './sample.json';

const defaultLight={sky:'#efd4c5',floor:'#4c4260',key:'#ffd9ab',rim:'#a6b9f3',fog:'#343454',depth:17};
const lighting={
  woods:{sky:'#cfddda',floor:'#344f45',key:'#f4d9aa',rim:'#a8c8c7',fog:'#536d64',depth:14},
  press:{sky:'#edc5ab',floor:'#554045',key:'#ffe0b1',rim:'#919ebf',fog:'#504855',depth:16},
  observatory:{sky:'#d4ceea',floor:'#3d435d',key:'#ffe0b2',rim:'#9fbdff',fog:'#424867',depth:16}
};

export async function createAtelier(plan=sample,options={}){
  const {architecture='hybrid',width=432,height=768,economy=false,backend='webgl',singlePassCards=false,preserveBuffer=true}=options;
  if(!['cutout','volume','hybrid'].includes(architecture))throw Error('Arquitetura inválida');
  const author=compilePlan(plan);
  let renderer;
  if(backend==='webgpu'){
    const {WebGPURenderer}=await import('three/webgpu');
    renderer=new WebGPURenderer({antialias:!economy,alpha:false});
    await renderer.init();
  }else renderer=new T.WebGLRenderer({antialias:!economy,preserveDrawingBuffer:preserveBuffer,alpha:false});
  renderer.setSize(width,height,false);renderer.setPixelRatio(1);
  renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.NoToneMapping;
  renderer.shadowMap.enabled=!economy;renderer.shadowMap.type=T.PCFShadowMap;
  // Cards have their own moving contact shadow. Cache the architecture shadow map per cut.
  if(backend==='webgl'&&architecture!=='volume')renderer.shadowMap.autoUpdate=false;
  const scene=new T.Scene();
  scene.background=new T.Color(defaultLight.fog);
  scene.fog=new T.Fog(defaultLight.fog,5,defaultLight.depth);
  const camera=new T.PerspectiveCamera(35,width/height,.055,55);
  const ambient=new T.HemisphereLight('#f1c5aa','#57476d',2.05);scene.add(ambient);
  const key=new T.DirectionalLight('#ffdcad',1.47);key.position.set(-3.5,6,3.1);
  key.castShadow=!economy;
  key.shadow.mapSize.set(economy?256:1024,economy?256:1024);
  Object.assign(key.shadow.camera,{left:-5,right:5,top:5,bottom:-5,near:.1,far:20});
  key.shadow.bias=-.00021;key.shadow.normalBias=.026;
  scene.add(key,key.target);
  const rim=new T.DirectionalLight('#a0b6ef',.60);rim.position.set(2.5,5,-3.5);scene.add(rim);
  const practical=new T.PointLight('#ffb66f',1.45,3,.95);scene.add(practical);
  const stages=new Map();
  for(const name of new Set(author.shots.map(s=>s.stage))){
    const set=createStage(name);set.visible=false;scene.add(set);stages.set(name,set);
  }
  const cast=new Map();
  for(const identity of new Set(author.shots.flatMap(s=>s.cast.map(a=>a.id)))){
    const actor=architecture==='volume'?await loadVolume():makeInkActor(author.profiles[identity],architecture,{singlePassCards});
    actor.shadow=groundShadow();
    scene.add(actor.root,actor.shadow);
    cast.set(identity,actor);
  }
  const props=new Map();
  for(const id of new Set(author.shots.flatMap(s=>s.props.map(a=>a.id)))){
    const prop=createProp(id);prop.traverse(o=>{o.castShadow=false;});props.set(id,prop);scene.add(prop);
  }
  const canvas=renderer.domElement;if(options.mount)options.mount.replaceChildren(canvas);
  const context=renderer.getContext?.();
  let identification;
  if(backend==='webgpu'){
    const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
    const info=adapter?.info;
    identification={backend:renderer.backend.isWebGPUBackend?'webgpu':'fallback',vendor:info?.vendor,device:info?.device,description:info?.description,architecture:info?.architecture};
  }else{
    const glInfo=context.getExtension('WEBGL_debug_renderer_info');
    identification={backend:'webgl2',vendor:glInfo?context.getParameter(glInfo.UNMASKED_VENDOR_WEBGL):null,
      renderer:glInfo?context.getParameter(glInfo.UNMASKED_RENDERER_WEBGL):null,maxTexture:renderer.capabilities.maxTextureSize};
  }
  const measurement=context?.getExtension?.('EXT_disjoint_timer_query_webgl2');
  let gpuPending=null, gpuMs=null;
  const digest={lastShot:-1};
  function render(frame,{capture=true,mouth=0,measureGpu=false}={}){
    const length=author.frames;
    if(!Number.isInteger(frame)||frame<0||frame>=length)throw Error('Quadro fora do storyboard');
    const t=performance.now();
    const index=author.shots.findIndex(s=>frame<s.end),shot=author.shots[index];
    const time=frame/30,u=(frame-shot.first)/(shot.end-shot.first-1);
    if(index!==digest.lastShot){
      for(const [id,g] of stages)g.visible=id===shot.stage;
      if(!economy)renderer.shadowMap.needsUpdate=true;
      digest.lastShot=index;
    }
    const light=lighting[shot.stage]??defaultLight;
    // Evaluate at the absolute frame, including after a backwards seek.
    const states={
      work:{ambient:1,key:1,rim:1,color:light.key},
      emergency:{ambient:.67,key:.82,rim:1.15,color:'#ff8064'},
      blackout:{ambient:.30,key:.16,rim:.50,color:'#a2b7ec'},
      signal:{ambient:.81,key:1.17,rim:1.18,color:'#b0d6ff'}
    };
    const before=states[shot.light]??states.work;
    const after=states[shot.lightTo]??before;
    const blend=shot.lightTo?smooth(u,shot.lightAt,Math.min(1,shot.lightAt+.12)):0;
    const mix=(field)=>before[field]+(after[field]-before[field])*blend;
    ambient.color.set(light.sky);
    ambient.groundColor.set(light.floor);
    ambient.intensity=(architecture==='hybrid'?1.40:1.45)*mix('ambient');
    key.color.set(before.color).lerp(new T.Color(after.color),blend);
    key.intensity=(architecture==='hybrid'?1.45:1.50)*mix('key');
    rim.color.set(light.rim);
    rim.intensity=.60*mix('rim');
    scene.fog.color.set(light.fog);
    scene.fog.far=light.depth;
    scene.background.set(light.fog);
    const positions=new Map();
    for(const [id,object] of props){
      const item=shot.props.find(p=>p.id===id);
      object.visible=Boolean(item);
      if(!item)continue;
      object.position.fromArray(item.at);
      object.rotation.set(0,item.state==='turn'?u*1.25:0,0);
      if(item.state==='slide')object.position.x+=smooth(u)*.32;
      if(id==='lantern'){
        const ignition=smooth(u,.51,.67);
        const bright=item.state==='ignite'?ignition:item.state==='extinguish'?1-ignition:Number(item.state==='lit');
        object.userData.glass.emissiveIntensity=.075+bright*(.77+.050*Math.sin(time*13));
        practical.position.copy(object.position).add(new T.Vector3(.04,.07,.08));
        practical.intensity=.20+1.25*bright;
      }
      positions.set(id,object.position.toArray());
    }
    if(!positions.has('lantern'))practical.intensity=0;
    for(const track of shot.cast)positions.set(track.id,locate(track,u));
    const focal=positions.get(shot.focus);
    const person=cast.has(shot.focus);
    const movement=smooth(u);
    const angle=(shot.cut==='reverse'?-.59:shot.cut==='detail'?.55:.15)+(shot.cameraSide??0)*.42;
    const drift=shot.motion==='lateral'?(movement-.5)*.27:0;
    const dolly=shot.cameraPush!==undefined?1-shot.cameraPush*movement:shot.motion==='dolly'?1-.13*movement:1;
    const radius={wide:6.0,medium:3.78,close:1.94,detail:1.39,reverse:3.55}[shot.cut]*dolly*(shot.stage==='orbit'?1.7:1);
    const health=shot.cut==='close'?1.76:shot.cut==='wide'?1.06:1.18;
    const lead=shot.cut==='wide'?.26:shot.cut==='close'?.030:.08;
    const ensemble=shot.ensemble&&shot.cut!=='detail'&&shot.cast.length>1?shot.cast.map(a=>positions.get(a.id)):null;
    const center=ensemble?focal.map((_,axis)=>ensemble.reduce((sum,p)=>sum+p[axis],0)/ensemble.length):focal;
    const target=new T.Vector3(center[0]+lead,center[1]+(person?health:0),center[2]);
    camera.position.set(target.x+Math.sin(angle+drift)*radius,target.y+(shot.cut==='wide'?.70:.19),target.z+Math.cos(angle+drift)*radius);
    camera.lookAt(target);
    let contact=0;
    for(const [id,actor] of cast){
      const track=shot.cast.find(a=>a.id===id);
      actor.root.visible=actor.shadow.visible=Boolean(track);
      if(!track)continue;
      let destination=positions.get(track.target)??null;
      if(track.act==='join'&&destination){
        const at=positions.get(id);
        destination=[(at[0]+destination[0])*.5,1.10,(at[2]+destination[2])*.5];
      }
      contact=Math.max(contact,actor.pose(track,u,time,destination,shot.speaker===id,mouth,angle));
      actor.shadow.position.x=actor.root.position.x;actor.shadow.position.z=actor.root.position.z;
    }
    const posed=performance.now();
    if(measurement&&measureGpu){
      if(gpuPending&&context.getQueryParameter(gpuPending,context.QUERY_RESULT_AVAILABLE)){
        if(!context.getParameter(measurement.GPU_DISJOINT_EXT))gpuMs=context.getQueryParameter(gpuPending,context.QUERY_RESULT)/1e6;
        else gpuMs=null;
        context.deleteQuery(gpuPending);gpuPending=null;
      }
      if(!gpuPending){
        gpuPending=context.createQuery();
        context.beginQuery(measurement.TIME_ELAPSED_EXT,gpuPending);
      }else measureGpu=false;
    }
    renderer.render(scene,camera);
    if(measurement&&measureGpu)context.endQuery(measurement.TIME_ELAPSED_EXT);
    const submitted=performance.now();
    const image=capture?canvas.toDataURL('image/webp',.92):null;
    const captured=performance.now();
    return {image,contact,poseMs:posed-t,submitMs:submitted-posed,readbackMs:captured-submitted,
      rasterGpuMs:gpuMs,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
  }
  const dispose=()=>{renderer.dispose();};
  render(0,{capture:false});
  return {length:author.frames,identification,render,author,canvas,dispose};
}
window.Atelier={async create(plan,options){
  const instance=await createAtelier(plan,{...options,mount:document.body});
  window.atelier=instance;
  return {length:instance.length,identification:instance.identification};
}};
if(new URLSearchParams(location.search).has('preview')){
  await window.Atelier.create();
  const started=performance.now();
  const play=()=>{window.atelier.render(Math.floor((performance.now()-started)*.03)%window.atelier.author.frames,{capture:false});requestAnimationFrame(play);};
  play();
}
