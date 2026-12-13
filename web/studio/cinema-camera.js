import * as T from 'three';

// Compose a portrait two-shot without changing actor poses, contact or action timing.
// The camera preserves its authored viewing angle, recenters between actors and
// moves back only as much as needed to contain both silhouettes.
export function fitPortraitPair(camera,target,positions){
 if(positions.length!==2)return null;
 const points=[];
 for(const position of positions)for(const dx of [-.43,.43])for(const dz of [-.30,.30])for(const y of [.05,2.43]){
  points.push(new T.Vector3(position.x+dx,position.y+y,position.z+dz));
 }
 const offset=camera.position.clone().sub(target);
 if(offset.lengthSq()<.05)offset.set(0,1,4);
 target.copy(positions[0]).add(positions[1]).multiplyScalar(.5);target.y+=1.23;
 camera.position.copy(target).add(offset);camera.lookAt(target);camera.updateMatrixWorld(true);
 const tanY=Math.tan(T.MathUtils.degToRad(camera.fov)*.5)/camera.zoom,tanX=tanY*camera.aspect;
 const v=new T.Vector3();let dolly=0;
 for(const p of points){
  v.copy(p).applyMatrix4(camera.matrixWorldInverse);const depth=-v.z;
  dolly=Math.max(dolly,Math.abs(v.x)/(tanX*.86)-depth,Math.abs(v.y)/(tanY*.88)-depth,camera.near+.1-depth);
 }
 camera.position.addScaledVector(offset.normalize(),dolly+.035);camera.lookAt(target);camera.updateMatrixWorld(true);
 let maxX=0,maxY=0;
 for(const p of points){v.copy(p).project(camera);maxX=Math.max(maxX,Math.abs(v.x));maxY=Math.max(maxY,Math.abs(v.y));}
 return {maxX,maxY,dolly};
}
