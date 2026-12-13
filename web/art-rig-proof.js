import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {VRMLoaderPlugin} from '@pixiv/three-vrm';
const W=360,H=640;
const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setSize(W,H);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;document.body.append(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color('#141b27');scene.fog=new THREE.FogExp2('#141b27',.06);
const camera=new THREE.PerspectiveCamera(34,W/H,.05,30);
const loader=new GLTFLoader();loader.register(parser=>new VRMLoaderPlugin(parser));
const asset=await loader.loadAsync('/rig-proof/model.vrm'),vrm=asset.userData.vrm;
if(!vrm||!vrm.humanoid)throw Error('Rig unavailable');
const meta=asset.parser.json.extensions.VRMC_vrm.meta;
if(!['personalProfit','corporation'].includes(meta.commercialUsage)||meta.avatarPermission!=='everyone'||meta.otherLicenseUrl)throw Error('Asset license requires manual review');
scene.add(vrm.scene);
const bounds=new THREE.Box3().setFromObject(vrm.scene),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
const factor=1.66/size.y;
vrm.scene.scale.setScalar(factor);vrm.scene.position.set(-center.x*factor,-bounds.min.y*factor,-center.z*factor);
let skins=0,bones=0,morphs=0;vrm.scene.traverse(o=>{if(o.isSkinnedMesh){skins++;bones+=o.skeleton.bones.length;o.castShadow=true;o.receiveShadow=true;}if(o.morphTargetInfluences)morphs+=o.morphTargetInfluences.length;});
if(skins<1||bones<20||morphs<1)throw Error('No useful skin or expressions');
const mat=(color,roughness=.8,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
function box(x,y,z,w,h,d,material){const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);return mesh;}
const floor=mat('#26333b',.52,.12),wall=mat('#293947'),frame=mat('#445765',.46,.35),dark=mat('#19232b'),amber=new THREE.MeshStandardMaterial({color:'#db9b53',emissive:'#e5a44d',emissiveIntensity:1.1});
box(0,-.075,0,10,.15,10,floor);box(0,1.5,-2.25,8,3,.18,wall);box(-2.25,1.5,-.4,.18,3,4,wall);
for(let i=0;i<5;i++){box(-1.75+i*.86,1.5,-2.1,.075,3,.1,frame);box(-1.75+i*.86,.48,-2.03,.72,.06,.09,frame);}
for(let i=0;i<4;i++){box(1.15, .45+i*.27,-1.65,.85,.22,.30,dark);box(1.4,.45+i*.27,-1.47,.12,.04,.025,amber);}
box(-.95,.91,-.85,.84,.09,.48,frame);box(-1.25,.44,-.85,.07,.88,.4,dark);box(-.66,.44,-.85,.07,.88,.4,dark);
box(-1.02,1.12,-1.04,.45,.33,.08,dark);box(-1.02,1.12,-.989,.38,.26,.025,new THREE.MeshStandardMaterial({color:'#427f8d',emissive:'#286873',emissiveIntensity:.8}));
box(0,2.54,-1.76,2.5,.05,.12,amber);
for(let i=0;i<7;i++)box(i*.6-1.8,.006,-.45,.015,.006,2.1,frame);
const fill=new THREE.HemisphereLight('#c9e3ff','#6a4230',1.25);scene.add(fill);
const key=new THREE.DirectionalLight('#ffe1b5',2.5);key.position.set(-2,3.2,2.2);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-3;key.shadow.camera.right=3;key.shadow.camera.top=3;key.shadow.camera.bottom=-3;key.shadow.bias=-.0003;scene.add(key);
const rim=new THREE.PointLight('#6bc2de',26,8,2);rim.position.set(1.6,2.3,-1.5);scene.add(rim);
const practical=new THREE.PointLight('#ffb34e',7,5,2);practical.position.set(-.9,2,-1.2);scene.add(practical);
const bone=name=>vrm.humanoid.getNormalizedBoneNode(name);
const rotate=(name,x=0,y=0,z=0)=>{const b=bone(name);if(b)b.rotation.set(x,y,z);};
const exp=(name,val)=>{if(vrm.expressionManager?.getExpression(name))vrm.expressionManager.setValue(name,val);};
const smooth=(a,b,t)=>THREE.MathUtils.smoothstep(t,a,b);
const hip=bone('hips'),hipRest=hip.position.clone();
let last=-1,mode='';
window.drawRig=(frame,variant)=>{
 const t=frame/30;
 if(mode!==variant||frame<last){vrm.springBoneManager?.reset();mode=variant;last=-1;}
 last=frame;
 const alert=smooth(.6,1.6,t)*(1-smooth(4.4,5.8,t)),reach=smooth(1.7,2.8,t)*(1-smooth(4.0,5.3,t)),breathe=Math.sin(t*2.15)*.014;
 hip.position.copy(hipRest);hip.position.x+=.025*alert;hip.position.y+=breathe-.022*reach;
 rotate('spine',.03+.10*reach,-.08*alert,-.025*reach);
 rotate('chest',-.02+breathe,.12*alert,.03*reach);
 rotate('neck',-.03*alert,.06*reach,.03*alert);
 rotate('head',-.07+.16*alert,-.14*alert+.25*reach,-.045*reach);
 rotate('leftShoulder',0,0,-.035*reach);rotate('rightShoulder',0,0,.025*alert);
 rotate('leftUpperArm',-.15*reach,-.16*reach,-1.12+.36*reach);
 rotate('rightUpperArm',.04,-.06,1.16-.08*alert);
 rotate('leftLowerArm',-.08,-.7*reach,-.35-.28*reach);
 rotate('rightLowerArm',-.08,.20,.25);
 rotate('leftHand',-.12*reach,.08*reach,-.05);rotate('rightHand',.03,0,.05);
 for(const side of ['left','right'])for(const finger of ['Index','Middle','Ring','Little'])for(const part of ['Proximal','Intermediate','Distal'])rotate(side+finger+part,0,0,(side==='left'?-1:1)*(.09+.10*(1-reach)));
 rotate('leftUpperLeg',0,0,-.018*reach);rotate('rightUpperLeg',0,0,.018*reach);rotate('leftLowerLeg',.035*reach,0,0);rotate('rightLowerLeg',.015*reach,0,0);
 const blink=Math.max(0,1-Math.abs(t-1.3)/.09,1-Math.abs(t-4.8)/.09);
 exp('blink',blink);exp('surprised',.48*alert*(1-reach));exp('sad',.16*alert);exp('happy',.25*smooth(4.4,5.7,t));exp('aa',.10*alert);
 if(vrm.lookAt){const look=new THREE.Vector3(-.3-.4*reach,1.4,2);vrm.lookAt.lookAt(look);}
 const cinematic=variant==='cinematic';
 fill.intensity=cinematic?.75:2;key.intensity=cinematic?2.8:.7;rim.intensity=cinematic?26:0;practical.intensity=cinematic?7:0;key.castShadow=cinematic;
 camera.position.set(.5-.55*smooth(0,5.8,t),1.22+.1*reach,3.28-.68*smooth(.8,5.2,t));camera.lookAt(0,1.04+.16*alert,0);
 vrm.update(1/30);renderer.render(scene,camera);
 return {image:renderer.domElement.toDataURL('image/png'),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
};
const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
window.rigReport={meta,skins,bones,morphs,renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),width:W,height:H,frames:180,fps:30};
