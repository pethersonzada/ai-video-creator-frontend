import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {fitPortraitPair} from './cinema-camera.js';
test('portrait framing fits both actors without changing their positions',()=>{
 const camera=new T.PerspectiveCamera(44,9/16,.045,48),target=new T.Vector3(0,1.45,-3.55);
 camera.position.set(1.95,2.3,-.25);camera.lookAt(target);
 const cast=[new T.Vector3(-.58,0,-3.3),new T.Vector3(.65,0,-4)];
 const before=cast.map(p=>p.toArray());const fit=fitPortraitPair(camera,target,cast);
 assert.ok(fit.maxX<=.87&&fit.maxY<=.89);
 assert.deepEqual(cast.map(p=>p.toArray()),before);
});
