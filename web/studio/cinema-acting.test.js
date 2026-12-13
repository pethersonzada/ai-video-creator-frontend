import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { aimLimb, ARM, makeArm } from './cinema-skin.js';
import { plantedFoot, poseWeights, strideAt } from './cinema-acting.js';
import { assisted } from './assisted.js';
import { validateBoard } from './story.js';

test('a sleeve deforms across three bones and follows a reachable wrist target',()=>{
  const root = new T.Group();
  const { shoulder, elbow, wrist, sleeveMesh } = makeArm(root,1,new T.MeshStandardMaterial());
  assert.equal(sleeveMesh.isSkinnedMesh,true);
  assert.equal(sleeveMesh.skeleton.bones.length,3);
  const weights = sleeveMesh.geometry.attributes.skinWeight;
  assert.ok(weights.array.some(weight=>weight>0&&weight<1));
  const point = new T.Vector3(.39,1.38,.40);
  aimLimb(shoulder,elbow,point,ARM.upper,ARM.lower,new T.Vector3(.65,-.7,0));
  assert.ok(wrist.getWorldPosition(new T.Vector3()).distanceTo(point)<1e-8);
});

test('a planted foot stays at one world position while the body travels',()=>{
  const path = [[0,[0,0,0]],[1,[0,0,5]]];
  const first = strideAt(path,.44,'walk'), second = strideAt(path,.46,'walk');
  assert.ok(second.distance>first.distance);
  const a = plantedFoot(first,-1,0,new T.Vector3());
  const b = plantedFoot(second,-1,0,new T.Vector3());
  assert.ok(a.distanceTo(b)<1e-8);
  assert.equal(strideAt([[0,[0,0,0]]],.5,'walk'),null);
});

test('pose changes blend over the cue and are independent of sampling order',()=>{
  const track = {pose:'walk',poses:[[0,'reach'],[.62,'walk']]};
  const sampleAt = time=>poseWeights(track,time);
  assert.deepEqual(sampleAt(.62),{from:'reach',to:'walk',blend:0});
  assert.ok(Math.abs(sampleAt(.685).blend-.5)<1e-12);
  assert.equal(sampleAt(.75).blend,1);
  assert.ok(Math.abs(sampleAt(.685).blend-.5)<1e-12);
});

test('assisted cues support safe new gestures and validate authored door contact',()=>{
  const board = assisted('Um encontro','[wave] Ela acenou.\n[point] Apontou para o bosque.\n[door] Abriu a porta.',{world:'forest',cinema:true}).board;
  assert.deepEqual(board.scenes.map(s=>s.blocking[0].cast[0].gesture),['wave','point',undefined]);
  const hand=board.scenes[2].blocking[0].cast[0].left;
  assert.deepEqual(hand.contact,[.18,.62]);
  hand.contact=[.62,.18];
  assert.throws(()=>validateBoard(board),/coreografia inválida/);
  delete hand.contact;
  assert.doesNotThrow(()=>validateBoard(board));
});
