import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {beat,locate,armIK} from './plan.js';
let original;
function toonMaterial(color,gradient){
  return new T.MeshToonMaterial({color,gradientMap:gradient});
}
function aim(bone,child,target){
  bone.updateWorldMatrix(true,true);
  const pivot=bone.getWorldPosition(new T.Vector3());
  const end=child.getWorldPosition(new T.Vector3()).sub(pivot).normalize();
  const desired=target.clone().sub(pivot).normalize();
  const world=bone.getWorldQuaternion(new T.Quaternion());
  const parent=bone.parent.getWorldQuaternion(new T.Quaternion());
  bone.quaternion.copy(parent.invert().multiply(new T.Quaternion().setFromUnitVectors(end,desired)).multiply(world));
}
export async function loadVolume(){
  original??=new GLTFLoader().loadAsync('/atelier-original.glb');
  const data=await original;
  const gradient=new T.DataTexture(Uint8Array.of(76,112,170,244),4,1,T.RedFormat);
  gradient.minFilter=T.NearestFilter;gradient.magFilter=T.NearestFilter;gradient.needsUpdate=true;
  const root=clone(data.scene);
  const materials=new Map();
  root.traverse(mesh=>{
    if(!mesh.isMesh)return;
    mesh.castShadow=mesh.receiveShadow=true;
    const name=mesh.material.name;
    if(!materials.has(name))materials.set(name,toonMaterial(mesh.material.color,gradient));
    mesh.material=materials.get(name);
  });
  const named=name=>root.getObjectByName(name.replaceAll('.',''));
  const bones=['pelvis','spine','head',...['L','R'].flatMap(side=>['upper','lower','hand','hip','ankle'].map(name=>name+'.'+side))];
  if(bones.some(name=>!named(name)?.isBone))throw Error('GLB sem o rig original');
  const rest=new Map(bones.map(name=>[name,named(name).quaternion.clone()]));
  let morph=null;root.traverse(o=>{if(o.morphTargetDictionary?.jaw!==undefined)morph=o;});
  return {root,pose(track,u,time,target,talking,mouth,view){
    const position=locate(track,u);root.position.fromArray(position);
    root.rotation.y=track.side<0?-.53:.29+view*.17;
    for(const [name,q] of rest)named(name).quaternion.copy(q);
    const action=beat(u,track.act);
    named('spine').rotateZ(.08*action.anticipate-.11*action.action+.015*Math.sin(time*3));
    const head=named('head');
    head.rotateZ(-.13*action.anticipate+.20*action.action);
    if(target)head.rotateY(Math.max(-.40,Math.min(.43,(target[0]-position[0])*.52)));
    if(morph)morph.morphTargetInfluences[morph.morphTargetDictionary.jaw]=talking?mouth*.8:action.action*.26;
    let miss=0;
    for(const side of ['L','R']){
      const upper=named('upper.'+side),lower=named('lower.'+side),hand=named('hand.'+side);
      root.updateWorldMatrix(true,true);
      if(track.act==='take'&&target&&side==='R'){
        const start=upper.getWorldPosition(new T.Vector3()),neutral=hand.getWorldPosition(new T.Vector3());
        const end=neutral.lerp(new T.Vector3(...target),action.grip);
        const result=armIK([start.x,start.y],[end.x,end.y],.363,.332,-1);
        aim(upper,lower,new T.Vector3(...result.elbow,(end.z+start.z)/2));
        aim(lower,hand,end);
        if(action.grip>.92)miss=hand.getWorldPosition(new T.Vector3()).distanceTo(end);
      }else{
        const v=(side==='R'?1:-1);
        upper.rotateZ(v*(.07+.34*action.action));
        upper.rotateX(Math.sin(time*2+.4*v)*.043);
        lower.rotateX(.12+.58*action.action);
      }
    }
    return miss;
  }};
}
