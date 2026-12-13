import * as T from 'three';

// Compose a portrait two-shot without changing actor poses, contact or action timing.
// The camera preserves its authored viewing angle, recenters between actors and
// moves back only as much as needed to contain both silhouettes.
export function fitPortraitPair(camera,target,positions,{ medium = false, corridor = false } = {}){
 if(positions.length<2)return null;
 const points=[];
 for(const position of positions)for(const dx of (medium ? [-.34,.34] : [-.43,.43]))for(const dz of [-.30,.30])for(const y of (medium ? [1.01,2.46] : [.05,2.46])){
  points.push(new T.Vector3(position.x+dx,position.y+y,position.z+dz));
 }
 const offset=camera.position.clone().sub(target);
 if(offset.lengthSq()<.05)offset.set(0,1,4);
 if(corridor){
  const z = Math.max(1.1, Math.abs(offset.z));
  offset.x = T.MathUtils.clamp(offset.x,-z*.25,z*.25);
 }
 target.set(0,0,0);for(const position of positions)target.add(position);target.multiplyScalar(1/positions.length);target.y+=medium ? 1.83 : 1.20;
 camera.position.copy(target).add(offset);camera.lookAt(target);camera.updateMatrixWorld(true);
 const tanY=Math.tan(T.MathUtils.degToRad(camera.fov)*.5)/camera.zoom,tanX=tanY*camera.aspect;
 const v=new T.Vector3();let dolly=0;
 for(const p of points){
  v.copy(p).applyMatrix4(camera.matrixWorldInverse);const depth=-v.z;
  dolly=Math.max(dolly,Math.abs(v.x)/(tanX*.86)-depth,Math.abs(v.y)/(tanY*.88)-depth,camera.near+.1-depth);
 }
 camera.position.addScaledVector(offset.normalize(),dolly+.035);camera.lookAt(target);camera.updateMatrixWorld(true);
 let maxX=0,maxY=0,minY=1;
 for(const p of points){v.copy(p).project(camera);maxX=Math.max(maxX,Math.abs(v.x));maxY=Math.max(maxY,Math.abs(v.y));minY=Math.min(minY,v.y);}
 return {maxX,maxY,minY,dolly,medium};
}
