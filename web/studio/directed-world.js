import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sample, PROPS } from './blocking.js';
import { cinemaProfile, faceAt, EXTERIORS } from './cinema-director.js';
import { fitPortraitPair } from './cinema-camera.js';
import { buildCinemaStage } from './cinema-stage.js';
import { buildRelayStage, RELAY_LOOKS } from './cinema-relay.js';
import { createCinemaFinish } from './cinema-finish.js';
import { createCinemaActor } from './cinema-character.js';
import { ARM, aimLimb } from './cinema-skin.js';
import { actingBeat, strideAt, plantedFoot, groundLeg, poseWeights, lookToward } from './cinema-acting.js';

const box = new T.BoxGeometry();
const ball = new T.SphereGeometry(1, 14, 10);
const pipe = new T.CylinderGeometry(1, 1, 1, 14);
const hoop = new T.TorusGeometry(1, .09, 7, 28);
const poly = new T.IcosahedronGeometry(1);
for (const geometry of [box, ball, pipe, hoop, poly]) geometry.userData.shared = true;

const paint = (color, extra) => new T.MeshStandardMaterial({ color, roughness: .72, ...extra });
const glow = color => new T.MeshBasicMaterial({ color });
const pi = Math.PI;

function mesh(group, geometry, material, x, y, z, sx, sy = sx, sz = sx) {
  const object = new T.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.scale.set(sx, sy, sz);
  group.add(object);
  return object;
}

function group(parent, x = 0, y = 0, z = 0) {
  const child = new T.Group();
  child.position.set(x, y, z);
  parent.add(child);
  return child;
}

// Merge only static scenery. Animated props and articulated limbs stay independent.
function batchStatic(root) {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert(), byMaterial = new Map();
  root.traverse(object=>{
    if(!object.isMesh || Array.isArray(object.material) || object.material.transparent) return;
    const groups=byMaterial.get(object.material)??[[],[]];
    groups[object.geometry.index?0:1].push(object);
    byMaterial.set(object.material,groups);
  });
  const batches=[...byMaterial].flatMap(([material,groups])=>groups.map(list=>[material,list]));
  for(const [material,list] of batches){
    if(list.length<2)continue;
    const parts=list.map(o=>o.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,o.matrixWorld)));
    const merged=mergeGeometries(parts);
    parts.forEach(g=>g.dispose());
    if(!merged)continue;
    for(const o of list)o.removeFromParent();
    const batch=new T.Mesh(merged,material);
    batch.matrixAutoUpdate=false;batch.updateMatrix();root.add(batch);
  }
  root.matrixAutoUpdate=false;root.updateMatrix();
}
function contactTexture() {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d'),g=ctx.createRadialGradient(32,32,2,32,32,32);
  g.addColorStop(0,'rgba(8,10,19,.76)');g.addColorStop(.45,'rgba(8,10,19,.42)');g.addColorStop(1,'rgba(8,10,19,0)');
  ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
  return new T.CanvasTexture(canvas);
}
function contactShadow(scene,map,width=1.25,depth=.86) {
  const material=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  const mesh=new T.Mesh(new T.PlaneGeometry(width,depth),material);
  mesh.rotation.x=-Math.PI/2;mesh.position.y=.045;scene.add(mesh);
  return mesh;
}
function architecture(parent, type, palette) {
  if(buildRelayStage(parent,type)||buildCinemaStage(parent,type))return;
  const { steel, stone, dark, floor, orange, cyan } = palette;
  mesh(parent, box, floor, 0, -.19, -8, 42, .33, 47);
  for (let n = 0; n < 11; n++)
    mesh(parent, box, stone, 0, -.013, 2 - n * 1.32, 2.6, .041, 1);

  if (type === 'room' || type === 'hall') {
    const wall = paint(0x3a3548), trim = paint(0x202632), wood = paint(0x765348);
    mesh(parent, box, wall, -3.4, 2.1, -2.2, .22, 4.2, 8.2);
    mesh(parent, box, wall, 3.4, 2.1, -2.2, .22, 4.2, 8.2);
    mesh(parent, box, wall, 0, 3.35, -5.5, 6.8, 1.7, .22);
    for (let i=0;i<9;i++) mesh(parent, box, wood, 0, .012, 1.6-i*.85, 6.7,.05,.82);
    for (const side of [-1,1]) {
      mesh(parent,box,trim,side*3.25,.13,-2.2,.13,.24,8.1);
      for(let i=0;i<3;i++) {
        mesh(parent,box,steel,side*3.24,2.9,-.7-i*2.1,.09,.5,.72);
        mesh(parent,box,orange,side*3.17,2.9,-.7-i*2.1,.04,.14,.48);
      }
    }
    if(type==='room'){
      mesh(parent,box,trim,-1.85,1.9,-5.36,2.55,2.4,.13);
      mesh(parent,box,cyan,-1.85,1.9,-5.28,2.27,2.1,.06);
      for(let i=0;i<5;i++) mesh(parent,box,steel,-2.8+i*.43,1.35+(i%3)*.17,-5.22,.32,1.12+(i%3)*.34,.04);
      mesh(parent,box,trim,-1.85,1.9,-5.16,.055,2.15,.06);
      mesh(parent,box,trim,-1.85,1.9,-5.16,2.3,.055,.06);
      mesh(parent,box,wood,2.2,.55,-2.8,1.4,1.1,.65);
      mesh(parent,box,orange,2.2,1.13,-2.8,.5,.06,.38);
      const shade=paint(0x5d495b);
      for(let i=0;i<5;i++)mesh(parent,box,shade,-3.22,1.7,-4.5+i*.22,.08,2.9,.12);
      mesh(parent,box,trim,2.13,.31,-3.8,1.65,.62,.7);
      mesh(parent,box,wall,2.13,.67,-4.07,1.6,.18,.18);
      mesh(parent,box,steel,2.1,2.67,-5.25,1.6,.055,.12);
      for(let i=0;i<3;i++)mesh(parent,box,trim,1.55+i*.55,2.88,-5.27,.42,.4,.06);
    }
  }
  if (type === 'tunnel' || type === 'chamber') {
    for (let n = 0; n < 5; n++) {
      const z = .6 - n * 2.2;
      mesh(parent, hoop, steel, 0, 1.16, z, 2.07, 2.45, .83);
      for (const side of [-1, 1]) {
        mesh(parent, box, dark, side * 2.14, .86, z - .95, .2, 1.81, 2.18);
        mesh(parent, box, cyan, side * 1.98, .47, z - .95, .05, .051, .76);
      }
    }
  }
  if (type === 'archive') {
    for (let n = 0; n < 6; n++) {
      const x = (n % 2 ? -1 : 1) * 2.5;
      const z = -2.2 - (n >> 1) * 1.65;
      mesh(parent, box, steel, x, 1.7, z, .74, 3.35, .84);
      for (let k = 0; k < 5; k++)
        mesh(parent, box, k === 2 ? orange : cyan, x, .52 + k * .49, z + .43, .48, .06, .034);
    }
    mesh(parent, hoop, steel, 0, 2.31, -5, 1.83);
  }
  if (type === 'dock') {
    for (const x of [-2.13, 2.13]) {
      for (let i = 0; i < 5; i++) {
        const z = 1.8 - i * 2.8;
        mesh(parent, pipe, dark, x, 2.48, z, .19, 5.1, .19);
        mesh(parent, box, steel, 0, 4.87, z, 5, .2, .41);
      }
    }
    mesh(parent, box, dark, .75, .077, -2.3, 1.55, .2, 2.1);
  }
  if (type === 'chamber') {
    mesh(parent, box, steel, 0, 2.88, -1.3, 3.85, .19, 3.65);
    mesh(parent, box, dark, 0, .32, -1.12, 2, .29, 1.8);
    const mist = mesh(parent, box, new T.MeshBasicMaterial({
      color: 0x75d9f2, transparent: true, opacity: .19, depthWrite: false,
    }), 0, .54, -.97, 3.65, .025, 4.1);
    mist.renderOrder = 3;
    mesh(parent, box, orange, 0, 2.72, -1.1, .65, .025, .06);
  }
}

function makeCity(parent, palette) {
  const windows = [];
  for (let i = 0; i < 10; i++) {
    const z = -1.8 - i * 1.82;
    const x = (i % 2 ? -1 : 1) * (2.65 + (i % 3) * .73);
    const height = 1.5 + (i * 7 % 10) * .29;
    mesh(parent, box, palette.stone, x, height / 2, z, 1.18, height, 1.16);
    mesh(parent, ball, palette.steel, x, height, z, .61, .54, .59);
    const lamp = paint(0x0a2028, { emissive: 0x6fffd4, emissiveIntensity: .035 });
    for (let y = .56; y < height; y += .54)
      mesh(parent, box, lamp, x, y, z + .585, .45, .19, .034);
    const top = mesh(parent, ball, lamp, x, height + .44, z, .072);
    windows.push({ lamp, top });
  }
  return windows;
}

function phoneMaterial(mode) {
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=256;
  const ctx=canvas.getContext('2d');
  const bg=ctx.createLinearGradient(0,0,128,256);bg.addColorStop(0,'#152539');bg.addColorStop(1,'#264b63');
  ctx.fillStyle=bg;ctx.fillRect(0,0,128,256);
  if(mode==='off'){ctx.fillStyle='#10151b';ctx.fillRect(0,0,128,256);}
  else{
    ctx.fillStyle='#9cd9da';ctx.font='bold 15px sans-serif';ctx.textAlign='center';
    ctx.fillText('23:50',64,27);
    ctx.fillStyle='#dde5eb';ctx.font='11px sans-serif';
    ctx.fillText(mode==='connected'?'EM LIGAÇÃO':'CHAMADA',64,77);
    ctx.font='bold 15px sans-serif';ctx.fillText(mode==='self'?'SEU NÚMERO':mode==='sister'?'IRMÃ':mode==='connected'?'00:10':'DESCONHECIDO',64,104);
    ctx.strokeStyle='#85ecb6';ctx.lineWidth=3;ctx.beginPath();ctx.arc(64,190,24,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle='#85ecb6';ctx.font='bold 20px sans-serif';ctx.fillText('☎',64,197);
    ctx.fillStyle='#c5e4ee';ctx.font='10px sans-serif';ctx.fillText(mode==='connected'?'CONECTADO':'ATENDER',64,235);
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  return new T.MeshBasicMaterial({map,toneMapped:false});
}
function objects(scene, palette) {
  const { steel, dark, cyan, orange } = palette;
  const beacon = group(scene, .93, 0, -.85);
  mesh(beacon, pipe, dark, 0, .36, 0, .25, .75, .25);
  const beaconLamp = mesh(beacon, ball, cyan, 0, .85, 0, .19);
  const gate = group(scene, 0, 0, -.64);
  mesh(gate, hoop, steel, 0, 1.23, 0, 1.3);
  const door = group(gate);
  mesh(door, box, dark, 0, 1.22, 0, 2.13, 2.32, .22);
  for (const x of [-.73, .73]) mesh(door, box, steel, x, 1.21, .112, .07, 2.03, .027);
  const lock = mesh(door, ball, orange, .03, 1.59, .122, .057);
  const button = group(scene, .13, 0, -.65);
  mesh(button, box, dark, 0, .76, 0, .86, 1.49, .59);
  mesh(button, box, steel, 0, 1.52, 0, 1.05, .43, .49);
  const cap = mesh(button, pipe, glow(0xff6252), .037, 1.59, .27, .092, .076, .092);
  cap.rotation.x = pi / 2;
  const screen = mesh(button, box, cyan, -.24, 1.55, .25, .21, .15, .018);
  for (let i = 0; i < 4; i++) mesh(button, box, dark, -.325 + i * .052, 1.55, .267, .018, .033 + i * .017, .010);
  const network = group(scene, 0, .14, -1.55);
  mesh(network, pipe, steel, 0, .62, 0, .29, 1.25, .29);
  const signal = mesh(network, hoop, cyan, 0, 1.4, 0, .61);
  const fuse = group(scene);
  const copper = paint(0xb37e49,{metalness:.74,roughness:.36});
  const ceramic = paint(0xbfbdac,{roughness:.52});
  const live = paint(0xed6635,{emissive:0xff4a18,emissiveIntensity:2.6});
  mesh(fuse,pipe,ceramic,0,0,0,.049,.31,.049).rotation.z=pi/2;
  for(const side of [-1,1])mesh(fuse,pipe,copper,side*.143,0,0,.058,.067,.058).rotation.z=pi/2;
  mesh(fuse,ball,live,.055,.04,.041,.021,.021,.015);
  const fusebox=group(scene);
  mesh(fusebox,box,steel,0,-.52,-.17,.77,1.92,.45);
  mesh(fusebox,box,dark,0,-.01,-.095,.61,.33,.43);
  mesh(fusebox,box,orange,0,.12,.137,.47,.022,.018);
  for(const side of [-1,1])mesh(fusebox,box,copper,side*.164,0,.011,.07,.108,.16);
  const radio = group(scene);
  mesh(radio, box, dark, 0, 0, 0, .29, .22, .13);
  const radioSignal=paint(0x99c9bd,{emissive:0x69d1bf,emissiveIntensity:2.1});
  mesh(radio,ball,dark,.086,.023,.077,.037,.030,.017);
  const radioLamp = mesh(radio, ball, radioSignal, .086, .023, .087, .025);
  mesh(radio, pipe, steel, -.09, .14, 0, .015, .144, .014);
  mesh(radio,box,steel,-.056,.037,.074,.128,.047,.013);
  for(let i=0;i<4;i++) mesh(radio,box,steel,-.05,-.032-i*.013,.074,.125,.005,.009);
  const buoy = group(scene);
  mesh(buoy, hoop, orange, 0, 0, 0, .46).rotation.x = pi / 2;
  mesh(buoy, hoop, cyan, 0, .026, 0, .39).rotation.x = pi / 2;
  mesh(buoy, box, steel, .41, 0, 0, .23, .15, .15);
  const beam = group(scene, -1.1, 1.3, .2);
  mesh(beam, box, steel, 0, 0, 0, .11, .13, 1.25);
  const hatch = group(scene, .52, .10, -1.05);
  mesh(hatch, box, dark, 0, 0, 0, 1.31, .21, 1.14);
  mesh(hatch, hoop, cyan, 0, .15, 0, .64).rotation.x = pi / 2;
  const handhold = group(scene, -.63, 1.62, .45);
  mesh(handhold, hoop, steel, 0, 0, 0, .19);
  const phone = group(scene);
  mesh(phone,box,dark,0,0,0,.17,.32,.055);
  const phoneMaterials=Object.fromEntries(['incoming','self','connected','sister','off'].map(m=>[m,phoneMaterial(m)]));
  const phoneScreen = mesh(phone,box,phoneMaterials.incoming,0,.015,.031,.145,.258,.006);
  mesh(phone,box,steel,0,-.134,.034,.049,.018,.007);
  const roomdoor=group(scene);
  mesh(roomdoor,box,steel,-.73,1.22,0,.13,2.44,.18);
  mesh(roomdoor,box,steel,.73,1.22,0,.13,2.44,.18);
  mesh(roomdoor,box,steel,0,2.44,0,1.58,.15,.18);
  const hinge=group(roomdoor,-.66,0,0);
  mesh(hinge,box,paint(0x654d47),.66,1.15,0,1.3,2.28,.13);
  mesh(hinge,box,steel,.66,1.15,.073,1.05,1.86,.025);
  const handle = mesh(hinge,ball,orange,1.19,1.30,.13,.074);
  const table=group(scene);
  mesh(table,box,paint(0x735142),0,1.03,0,1.2,.14,.67);
  for(const x of [-.48,.48]) for(const z of [-.25,.25])
    mesh(table,box,steel,x,.5,z,.09,1,.09);
  return { fuse,fusebox,fuseLamp:live,phone, phoneScreen, phoneMaterials, roomdoor, hinge, handle, table, beacon, beaconLamp, gate, door, lock, button, cap, screen, network, signal,
    radio, radioLamp, buoy, hatch, beam, handhold };
}

// An analytical two-link arm places the hand at the authored contact point.
// The forearm and wrist are rotated separately; the fingertip is the endpoint
// during the press, and the palm is the endpoint during grip/impact.
function reach(rig, arm, hand, target, side) {
  rig.base.worldToLocal(target);
  const finger = hand.shape === 'finger';
  const extra = finger ? .135 : hand.shape === 'fist' ? .064 : 0;
  aimLimb(arm.shoulder, arm.elbow, target, ARM.upper, ARM.lower + extra,
    new T.Vector3(side * .6, -.72, -.07));
  arm.wrist.rotation.z = hand.shape === 'grip' ? side * .21 : 0;
  arm.finger.visible = finger;
}

const bodyPoses = {
  stand: [0, .03, 0], reach: [-.11, .18, .14], brace: [-.8, .98, .46],
  swim: [-.53, .69, .25], kneel: [-1.02, 1.34, .62], float: [-.52, .63, .32], pull: [-.91, 1.12, .53],
  walk: [-.09,.22,.18], run: [-.26,.38,.46], listen: [0,.06,.16],
};

function perform(rig, track, u, time, gaze, handTarget, speech) {
  rig.base.visible = Boolean(track);
  if (!track) return;
  rig.base.position.fromArray(sample(track.position, u));
  rig.base.rotation.set(...(sample(track.tilt, u) ?? [0, 0, 0]));
  rig.base.rotation.y += sample(track.yaw, u);
  rig.head.rotation.set(...(sample(track.head, u) ?? [0, 0, 0]));
  const phase=rig.profile?track.id.charCodeAt(0)*.021:track.id==='brother'?1.23:0;
  const face=faceAt(track.mood,time,phase);
  const transition=T.MathUtils.smoothstep(u,0,.22);
  if(track.previousMood && track.previousMood!==track.mood){
    const prior=faceAt(track.previousMood,time,phase);
    for(const key of ['eye','mouthX','mouthY'])face[key]=T.MathUtils.lerp(prior[key],face[key],transition);
  }
  const speaking=Boolean(speech);
  const acting=rig.profile;
  const gesture=track.gesture;
  const identity=rig.profile==='keeper'?.79:1;
  const body=actingBeat(u,gesture,identity);
  const reaction=gesture==='flinch';
  if(acting){
    const movement=gesture ? body.action : body.action*.24;
    rig.head.rotation.x+=(reaction?.17:-.12)*body.anticipation+(reaction?-.16:.105)*movement
      -.068*body.settle+Math.sin(time*2.4+phase)*.018;
    rig.head.rotation.z+=(reaction?.10:.066)*movement-.043*body.settle;
    rig.head.rotation.y+=Math.sin(u*pi)*.048*Math.sin(phase*4);
  }
  rig.head.rotation.z+=face.headTilt;
  const {from, to:pose, blend} = poseWeights(track,u);
  const [hipAngle, kneeAngle, armAngle] = bodyPoses[pose].map(
    (angle, index) => T.MathUtils.lerp(bodyPoses[from][index], angle, blend));
  const swimming = pose === 'swim' || pose === 'float';
  const locomotion = pose === 'walk' || pose === 'run';
  const onGround = !track.tilt && track.position.every(([, position]) => Math.abs(position[1]) < .001);
  const stride = rig.skinned && onGround && locomotion ? strideAt(track.position,u,pose) : null;
  const stationary = rig.skinned && onGround && ['stand','listen','reach'].includes(pose);
  // Feet are sampled before the body shifts. Contacts remain in world coordinates.
  const anchors=rig.expressive&&stationary&&!track.left&&!track.right?[-1,1].map(side=>rig.base.localToWorld(new T.Vector3(side*.166,.15,.048))):null;
  if(anchors){
    const sway=.027*Math.sin(time*1.7+phase)+.022*body.action;
    rig.base.position.add(new T.Vector3(sway,-.012*body.action,0).applyAxisAngle(new T.Vector3(0,1,0),rig.base.rotation.y));
    rig.base.rotation.z+=sway*.65;
    rig.head.rotation.z-=sway*.32;
  }
  const kick = stride ? Math.sin(stride.distance / stride.gait.stride * pi * 2) * stride.strength :
    swimming ? Math.sin(u * 13.5) * .37 : locomotion && !rig.skinned ?
      Math.sin(time * (pose==='run'?14:8)) * (pose==='run'?.64:.35) : 0;
  if (stride){
    const gaitPhase=stride.distance/stride.gait.stride*pi*2;
    rig.base.position.y-=stride.strength*(.078-Math.abs(kick)*.043);
    if(acting){
      rig.base.rotation.z+=Math.sin(gaitPhase)*.036*stride.strength;
      rig.head.rotation.z-=Math.sin(gaitPhase-.28)*.025*stride.strength;
    }
  }
  else if (locomotion && !rig.skinned) rig.base.position.y += Math.abs(kick)*.07;
  let eyeTurn=0;
  if (rig.skinned && gaze && !track.head){
    eyeTurn=lookToward(rig.base.position,gaze,rig.base.rotation.y);
    rig.head.rotation.y += eyeTurn*(.53+.29*T.MathUtils.smoothstep(u,0,1));
    if(track.look)rig.head.rotation.x+=T.MathUtils.clamp(Math.atan2(1.96-gaze[1],Math.max(.4,Math.hypot(gaze[0]-rig.base.position.x,gaze[2]-rig.base.position.z))),-.35,.45)*.70;
  }
  if (rig.skinned) rig.head.rotation.x += Math.sin(time * 2.05) * .013;
  rig.base.updateWorldMatrix(true,false);
  for (let index = 0; index < 2; index++) {
    const side = index ? 1 : -1;
    const leg = rig.legs[index], arm = rig.arms[index];
    leg.hip.rotation.set(hipAngle + side * kick, 0, side * .113);
    leg.knee.rotation.set(kneeAngle + Math.max(side * kick, 0) * .78, 0, 0);
    if (leg.ankle) leg.ankle.rotation.set(0, 0, 0);
    if (stride) groundLeg(rig, leg, plantedFoot(stride,side,rig.base.rotation.y,new T.Vector3()));
    if (stationary) {
      const foot = anchors?.[index]??rig.base.localToWorld(new T.Vector3(side * .166,.15,.048));
      groundLeg(rig,leg,foot);
    }
    const breath = rig.skinned ? Math.sin(time * 2.05 + index * .32) * .027 : 0;
    arm.shoulder.rotation.set(-armAngle + side * kick * .35 + breath, 0, side * (.12 + armAngle * .29));
    arm.elbow.rotation.set(-.24 - armAngle * .31, 0, 0);
    arm.wrist.rotation.set(0, 0, 0);
    arm.finger.visible = false;
    const hand = index ? track.right : track.left;
    let gripAmount=0;
    if (hand?.hold) {
      const [start,end]=hand.hold;
      const weight=T.MathUtils.smoothstep(u,Math.max(0,start-.16),start)*
        (1-T.MathUtils.smoothstep(u,end,Math.min(1,end+.15)));
      gripAmount=weight;
      if(weight>0){
        const shoulder=arm.shoulder.quaternion.clone(), elbow=arm.elbow.quaternion.clone();
        reach(rig,arm,hand,handTarget(hand,new T.Vector3()),side);
        arm.shoulder.quaternion.slerp(shoulder,1-weight);
        arm.elbow.quaternion.slerp(elbow,1-weight);
        arm.wrist.rotation.z*=weight;
      }
    } else if (hand?.contact && u > hand.contact[1]) {
      const release = 1 - T.MathUtils.smoothstep(u,hand.contact[1],Math.min(1,hand.contact[1]+.17));
      if (release > 0) {
        const shoulder = arm.shoulder.quaternion.clone(), elbow = arm.elbow.quaternion.clone();
        reach(rig,arm,hand,handTarget(hand,new T.Vector3()),side);
        arm.shoulder.quaternion.slerp(shoulder,1-release);
        arm.elbow.quaternion.slerp(elbow,1-release);
        arm.wrist.rotation.z *= release;
        gripAmount=release;
      }
    } else if(hand){reach(rig,arm,hand,handTarget(hand,new T.Vector3()),side);gripAmount=1;}
    else if(acting&&(gesture==='talk'||reaction)){
      const emphasis=speech?Math.min(1,speech.open*.65+speech.width*.28):.14;
      const motion=body.action*(reaction?1:.61+emphasis*.34);
      const lead=index===(rig.profile==='keeper'?0:1)?1:.40;
      arm.shoulder.rotation.x+=body.anticipation*.16-(reaction?.74:.46)*motion*lead;
      arm.shoulder.rotation.z+=side*((reaction?.30:.18)*motion+body.settle*.07);
      arm.elbow.rotation.x-=((reaction?.62:.52)*motion+body.settle*.09)*lead;
      arm.wrist.rotation.y+=side*(body.settle*.37-motion*.29);
      arm.wrist.rotation.x+=motion*.21-body.anticipation*.13;
    }
    else if (index === 1 && track.gesture) {
      const envelope = T.MathUtils.smoothstep(u,.10,.35) * (1 - T.MathUtils.smoothstep(u,.73,.97));
      const waving = track.gesture === 'wave';
      arm.shoulder.rotation.x -= (waving ? 2.13 : 1.48)*envelope;
      arm.shoulder.rotation.z += (waving ? .47 : .14)*envelope;
      arm.elbow.rotation.x -= (waving ? .53 : -.15)*envelope;
      arm.wrist.rotation.z = waving ? Math.sin(u * pi * 11) * .40 * envelope : 0;
      arm.finger.visible = !waving && envelope > .65;
    }
    for(const [digitIndex,{digit,tip}] of (arm.digits??[]).entries()){
      const close=hand?.shape==='finger'&&digitIndex===1?0:gripAmount;
      const rest=.16+digitIndex*.065+Math.sin(time*2.1+index+digitIndex*.24)*.04;
      const point=rig.expressive&&hand?.shape==='finger'&&digitIndex===1;
      digit.rotation.x=point?0:rest+close*.79;
      tip.rotation.x=point?0:.12+close*.72;
      if(rig.expressive)digit.rotation.z=point?0:side*(digitIndex-1.5)*(.065+.05*(1-close));
    }
    if(rig.expressive&&arm.thumb){arm.thumb.digit.rotation.x=.25+gripAmount*.5;arm.thumb.tip.rotation.x=.15+gripAmount*.45;}
    const angles={worry:-.35,fear:-.48,focus:.30,surprise:-.12,relief:-.07};
    const browHeight={surprise:.161,fear:.141,worry:.127,focus:.110,relief:.115};
    rig.eyebrows[index].rotation.z=side*T.MathUtils.lerp(angles[track.previousMood]??angles[track.mood]??0,angles[track.mood]??0,transition);
    rig.eyebrows[index].position.y=T.MathUtils.lerp(browHeight[track.previousMood]??(track.previousMood ? .118 : (browHeight[track.mood]??.118)),browHeight[track.mood]??.118,transition);
    rig.eyes[index].scale.y=face.eye*(rig.expressive?1+side*.045*Math.sin(time*1.45+phase):1);
    if(acting){
      rig.eyebrows[index].rotation.z+=side*(reaction?-.29:.12)*body.action;
      rig.eyebrows[index].position.y+=body.anticipation*.012+body.action*(reaction?.025:.012)*(index?.72:1);
    }
    if(rig.irises?.[index]){const glance=rig.expressive?.005*Math.sin(Math.floor((time+phase)*1.9)*2.31):0;rig.irises[index].position.x=.007+face.gazeX+eyeTurn*.010+glance;rig.irises[index].position.y=-.003+face.gazeY;}
  }
  rig.mouth.scale.y=speaking ? .007+speech.open*.038 : acting ? face.mouthY*.47 : face.mouthY;
  rig.mouth.scale.x=speaking ? .047*speech.width : acting ? face.mouthX*.82 : face.mouthX;
  if(rig.lipEdge){
    const mouth=rig.mouth, open=speaking?speech.open*(1-(speech.seal??0)):.10+face.mouthY*3;
    const rounded=speech?.round??0;
    mouth.scale.x=(speaking?.051*speech.width:.045)*(1-rounded*.26);
    mouth.scale.y=.004+open*.054;
    mouth.position.y=-.120-open*.024;
    rig.headSkin.morphTargetInfluences[0]=open*.83;
    rig.lipEdge.scale.set(mouth.scale.x*1.11,mouth.scale.y+.007,1);
    rig.lipEdge.position.y=mouth.position.y;
    rig.teeth.visible=speaking&&open>.13&&(speech.teeth??0)>.2;
    rig.teeth.position.y=mouth.position.y+mouth.scale.y*.42;
    rig.teeth.scale.set(mouth.scale.x*.72,.004+(speech?.teeth??0)*.004,.005);
    rig.smile.visible=!speaking&&track.mood==='relief';
    return;
  }
  if (rig.smile) {
    const smiling = track.mood === 'relief' && !speaking;
    rig.smile.visible = smiling;
    rig.teeth.visible = smiling;
    rig.mouth.visible = !smiling;
  }
}

function createMotes(scene, economical) {
  const count = economical ? 48 : 114;
  const data = new Float32Array(count * 3);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(data, 3));
  geometry.attributes.position.setUsage(T.DynamicDrawUsage);
  const sin = Float32Array.from({length:count},(_,i)=>Math.sin(i*19.791));
  const cos = Float32Array.from({length:count},(_,i)=>Math.cos(i*19.791));
  const depth = Float32Array.from({length:count},(_,i)=>Math.cos(i*19.791*.31));
  const material = new T.PointsMaterial({ color: 0xb7fbe8, size: .025, transparent: true, opacity: .35, depthWrite: false });
  const points = new T.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);
  return (time, event, elapsed) => {
    const active = event && elapsed < .5;
    const intense = active && event.effect === 'current';
    for (let i = 0; i < count; i++) {
      const n = i * 19.791;
      const a = ((i * .381966 + time * (intense ? .42 : .016)) % 1);
      if (active && event.effect !== 'current' && i < 32) {
        const offset = .07 + elapsed * 1.8;
        data[i * 3] = event.position[0] + cos[i] * offset;
        data[i * 3 + 1] = event.position[1] + sin[i] * offset + elapsed;
        data[i * 3 + 2] = event.position[2] + .21 + depth[i] * offset;
      } else {
        data[i * 3] = sin[i] * 5.1;
        data[i * 3 + 1] = ((i * .61803 + time * .09) % 1) * 4.3;
        data[i * 3 + 2] = a * 13.5 - 11;
      }
    }
    material.size = intense ? .065 : active ? .045 : .021;
    geometry.attributes.position.needsUpdate = true;
  };
}

export function createDirectedWorld(canvas, board, width, height, actor, options={}) {
  const economical=options.economical??false;
  const directed=board.version===2;
  const renderer = new T.WebGLRenderer({ canvas, antialias: !economical, alpha:false, preserveDrawingBuffer:false, powerPreference:'high-performance' });
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  const finish = directed ? createCinemaFinish(renderer,width,height,{genre:board.genre,economical,finish:options.finish}) : null;
  const scene = new T.Scene();
  scene.background = new T.Color(0x102c3c);
  const terrestrial=board.world!=='ocean';
  renderer.shadowMap.enabled=terrestrial&&!economical;
  renderer.shadowMap.type=directed?T.PCFShadowMap:T.PCFSoftShadowMap;
  scene.fog = new T.Fog(0x102c3c, 5.8, 28);
  const camera = new T.PerspectiveCamera(40, width / height, .045, 48);
  const hemi=new T.HemisphereLight(0xb8eaff, 0x423154, 2.1);scene.add(hemi);
  const key = new T.DirectionalLight(0xabeaff, 2.13);
  key.position.set(3, 7, 3);
  if(terrestrial&&!economical){key.castShadow=true; key.shadow.mapSize.set(width>=720?1024:512,width>=720?1024:512); key.shadow.camera.left=-4;key.shadow.camera.right=4;key.shadow.camera.top=4;key.shadow.camera.bottom=-4;key.shadow.bias=-.0005;if(directed){key.shadow.normalBias=.019;key.shadow.radius=2;}}
  scene.add(key);
  const rim = new T.DirectionalLight(0x8cdcca, 1.73);
  rim.position.set(-4, 3, -5);
  scene.add(rim);
  const fill=new T.DirectionalLight(0xa4c8e4,.55);fill.position.set(-3,2,5);scene.add(fill);
  const hot = new T.PointLight(0xff8d46, 2.2, 5);
  hot.position.set(.6, 2.7, 1.6);
  scene.add(hot);
  const palette = { steel: paint(0x477083, { metalness: .27 }), stone: paint(0x315268),
    dark: paint(0x12273a), floor: paint(0x0e3448), orange: glow(0xffac61), cyan: glow(0x94ffdf) };
  const beats=board.scenes.flatMap(s=>s.blocking??[]);
  const usedStages=[...new Set(beats.map(b=>b.stage))];
  const sets = Object.fromEntries(usedStages.map(name => [name, new T.Group()]));
  for (const [name, set] of Object.entries(sets)){architecture(set,name,palette);batchStatic(set);}
  const city = group(scene);
  const windows = usedStages.some(s=>['street','bridge','dock'].includes(s))?makeCity(city,palette):[];
  city.visible=false;
  const props = objects(scene, palette);
  const characterStyle = options.characterStyle ?? 'hybrid';
  const castDesigns = directed ? Object.fromEntries(board.cast.map(person=>[person.id,person])) : {
    iris: board.character ?? { suit:'#a98458', skin:'#bc8160', hair:'#392b3e', hairStyle:'short' },
    brother: { suit:'#3c7897', skin:'#9c604d', hair:'#35263b', hairStyle:'bob' },
  };
  const actors = Object.fromEntries(Object.entries(castDesigns).map(([id,design])=>[
    id, characterStyle === 'legacy' ? actor(scene,board.world,id === 'iris' ? board.character :
      { suit:'#337ccb',skin:'#ae7456',hair:'#24233c',hairStyle:'bob' },true) :
      createCinemaActor(scene,board.world,design,['hybrid','expressive'].includes(characterStyle),id,characterStyle==='expressive'),
  ]));
  const cutouts = options.cutoutFactory ? Object.fromEntries(Object.entries(actors).map(
    ([id,rig])=>[id,options.cutoutFactory(scene,rig,castDesigns[id])])) : null;
  if(terrestrial&&!economical){
    for(const rig of Object.values(actors)) rig.base.traverse(o=>{if(o.isMesh&&!o.material.transparent)o.castShadow=true;});
    for(const set of Object.values(sets)) set.traverse(o=>{if(o.isMesh)o.receiveShadow=true;});
  }
  const contactMap=terrestrial&&(economical||directed)&&options.finish?.contact!==0?contactTexture():null;
  const shadows=contactMap?Object.fromEntries(Object.keys(actors).map(id=>[id,{
    body:contactShadow(scene,contactMap),
    feet:directed?[contactShadow(scene,contactMap,.40,.35),contactShadow(scene,contactMap,.40,.35)]:[],
  }])):{};
  const footPoint=new T.Vector3();
  const particulate = createMotes(scene,economical);
  let activeBeat, activeSet, activeCast=[], activeProps=[], framing=null, activeProgress=.5;
  let practicals=[];
  const warmLight=new T.Color(), alternateLight=new T.Color();
  const contact = new T.Vector3(), expected = new T.Vector3();
  const gripAnchors={radio:[-.126,-.021,.075],fuse:[-.033,.019,.038],fusebox:[0,.07,.161]};
  function handTarget(hand, out) {
    const interval = hand.contact;
    if(hand.hold && props[hand.object]?.visible){
      const object=props[hand.object];
      return object.localToWorld(out.fromArray(gripAnchors[hand.object]??[0,0,0]));
    }
    if (interval && props.roomdoor.visible && activeProgress >= interval[0] && activeProgress <= interval[1])
      return props.handle.getWorldPosition(out);
    return out.fromArray(sample(hand.position,activeProgress));
  }
  function contactError() {
    let worst = 0;
    for(const [,rig,track] of activeCast){
      if (!track) continue;
      for (const [index, hand] of [track.left,track.right].entries()) {
        if (!hand || (hand.contact && activeProgress > hand.contact[1]) || (hand.hold && (activeProgress<hand.hold[0]||activeProgress>hand.hold[1]))) continue;
        const length = hand.shape === 'finger' ? .135 : hand.shape === 'fist' ? .064 : 0;
        rig.arms[index].wrist.localToWorld(contact.set(0,-length,0));
        handTarget(hand,expected);
        worst = Math.max(worst, contact.distanceTo(expected));
      }
    }
    return worst;
  }
  let look=cinemaProfile(board.world,usedStages[0]);
  const cameraTarget=new T.Vector3();
  const cableBuffer = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(), new T.Vector3()]);
  const cable = new T.Line(cableBuffer, new T.LineBasicMaterial({ color: 0xffb870 }));
  cable.frustumCulled = false;
  scene.add(cable);
  const defaultBeat = board.scenes[0].blocking[0];

  function frame(_action, time, _phase, beat = defaultBeat, u = .5, speech) {
    activeProgress = u;
    if(beat!==activeBeat){
      if(activeSet!==sets[beat.stage]){
        activeSet?.removeFromParent();activeSet=sets[beat.stage];scene.add(activeSet);
        const lamps=new Set();
        if(directed)activeSet.traverse(object=>{if(object.material?.userData.practical)lamps.add(object.material);});
        practicals=[...lamps];
        city.visible=['street','bridge','dock'].includes(beat.stage);
        look=RELAY_LOOKS[beat.stage]??cinemaProfile(board.world,beat.stage);
        scene.background.setHex(look.sky);scene.fog.color.copy(scene.background);scene.fog.near=look.fogNear;scene.fog.far=look.fogFar;
        if(options.finish?.fog===0){scene.fog.near=48;scene.fog.far=96;}
        renderer.toneMappingExposure=look.exposure;key.color.setHex(look.key);key.intensity=look.keyPower;
        rim.color.setHex(look.rim);rim.intensity=look.rimPower;hemi.color.setHex(look.fill);hemi.groundColor.setHex(look.ground);hemi.intensity=look.ambient;
        fill.color.setHex(look.fill);hot.color.setHex(look.accent);
      }
      activeCast=Object.entries(actors).map(([id,rig])=>[id,rig,beat.cast.find(track=>track.id===id)]);
      activeProps=beat.props??[];
      for(const id of PROPS)props[id].visible=false;
      for(const prop of activeProps){
        props[prop.id].visible=true;
        if(prop.id==='phone')props.phoneScreen.material=props.phoneMaterials[prop.display??'incoming'];
      }
      if(camera.fov!==beat.camera.lens){camera.fov=beat.camera.lens;camera.updateProjectionMatrix();}
      activeBeat=beat;
    }
    for(const prop of activeProps){
      props[prop.id].position.fromArray(sample(prop.position,u));
      props[prop.id].rotation.set(...(sample(prop.tilt,u)??[0,0,0]));
      props[prop.id].rotation.y+=sample(prop.spin,u)??0;
    }
    props.door.position.x = (sample(beat.gate, u) ?? 0) * 2.21;
    props.handle.position.y = beat.cast.some(({left,right})=>left?.contact||right?.contact) ? 1.30 : 1.12;
    props.hinge.rotation.y = -(sample(beat.gate,u)??0)*Math.PI*.54;
    for(const [id,rig,track] of activeCast){
      const lookActor=track?.look ? beat.cast.find(other=>other.id===track.look) :
        (!directed||beat.cast.length===2) ? beat.cast.find(other=>other.id!==id) : undefined;
      const lookProp=track?.look && activeProps.find(prop=>prop.id===track.look);
      const gaze=lookActor ? sample(lookActor.position,u).map((x,i)=>i===1?x+1.97:x)
        : lookProp ? sample(lookProp.position,u) : null;
      perform(rig,track,u,time,gaze,handTarget,id===beat.speaker?speech:null);
      if(shadows[id]){
        const {body,feet}=shadows[id];
        const grounded=Boolean(track)&&rig.base.position.y<.5;
        body.visible=grounded;
        if(grounded){
          body.position.x=rig.base.position.x;
          body.position.z=rig.base.position.z;
          if(directed)body.material.opacity=.57;
        }
        for(const [index,foot] of feet.entries()){
          foot.visible=grounded;
          if(grounded){
            rig.legs[index].ankle.getWorldPosition(footPoint);
            foot.position.set(footPoint.x,.046,footPoint.z+.052);
            foot.material.opacity=.69*(1-T.MathUtils.smoothstep(footPoint.y,.18,.40));
          }
        }
      }
    }
    const power = sample(beat.power, u) ?? 0;
    for (let i = 0; city.visible && i < windows.length; i++) {
      const activated = T.MathUtils.smoothstep(power, i / windows.length, (i + 1) / windows.length);
      windows[i].lamp.emissiveIntensity = .035 + activated * 2.5;
      windows[i].top.scale.setScalar(.071 + activated * .09);
    }
    let lastEvent;for(const event of beat.events){if(event.at<=u&&(!lastEvent||event.at>=lastEvent.at))lastEvent=event;}
    const elapsed = lastEvent ? u - lastEvent.at : 1;
    const flash = Math.max(0, 1 - elapsed * 12);
    props.lock.scale.setScalar(.057 + flash * .067);
    props.beaconLamp.scale.setScalar(.13 + flash * .12);
    props.radioLamp.scale.setScalar(.032 + flash * .05);
    if(props.phone.visible && lastEvent?.sound==='ring') props.phone.position.x += Math.sin(time*45)*.012*flash;
    props.cap.position.z = .27 - (sample(beat.button, u) ?? 0) * .038;
    props.screen.scale.y = .15 + power * .05;
    props.signal.rotation.set(.18, u * pi, 0);
    props.signal.scale.setScalar(.52 + power * .43);
    hot.intensity = 1.6 + flash * 4.6;
    if(directed){
      const outside=beat.stage==='relay-yard';
      const light=options.finish?.practicals===0?'neutral':beat.light;
      const next=light==='neutral'?light:beat.lightTo??light;
      const blend=beat.lightTo?T.MathUtils.smoothstep(u,beat.lightAt,beat.lightAt+.08):0;
      const level=(id,table,standard)=>table[id]??standard;
      const mix=(table,standard)=>T.MathUtils.lerp(level(light,table,standard),level(next,table,standard),blend);
      key.intensity=look.keyPower*mix({blackout:.56,emergency:.86},1);
      hemi.intensity=look.ambient*mix({blackout:.78,emergency:.94},1.07);
      rim.intensity=look.rimPower*mix({blackout:.88},1);
      const colors={blackout:0xe5583e,emergency:0xe5583e,signal:0x67c7ea};
      hot.color.copy(warmLight.setHex(colors[light]??look.accent).lerp(alternateLight.setHex(colors[next]??look.accent),blend));
      hot.position.set(outside?-1.7:1.22,outside?2.85:2.40,outside?1.18:-.61);
      hot.intensity=mix({neutral:0,blackout:1.40,emergency:3.65+flash*3.8},5.5+flash*2.7);
      const brightness=mix({neutral:.22,blackout:.09,emergency:.72},1);
      for(const material of practicals){
        material.color.copy(material.userData.practical.color).multiplyScalar(.42+.58*brightness);
        material.emissiveIntensity=material.userData.practical.intensity*brightness;
      }
      props.fuseLamp.emissiveIntensity=2.6*brightness;
      if(props.radio.visible)props.radioLamp.scale.setScalar(beat.voice==='radio'||beat.light==='signal' ?
        .017+Math.sin(time*21)*.004*(speech?.open??.52) : .008);
    }
    cable.visible = props.buoy.visible && ['dock', 'chamber'].includes(beat.stage);
    if (cable.visible) {
      const array = cableBuffer.attributes.position.array;
      array.set(beat.stage === 'dock' ? [-.25, .83, 1.48] : [-.2, .41, 2.0], 0);
      array.set([props.buoy.position.x * .68, Math.max(.13, props.buoy.position.y * .72), props.buoy.position.z + .48], 3);
      props.buoy.position.toArray(array, 6);
      cableBuffer.attributes.position.needsUpdate = true;
    }
    particulate(time, lastEvent?.effect ? lastEvent : undefined, elapsed);
    const forestCorridor = beat.stage === 'forest-path';
    camera.position.fromArray(sample(beat.camera.position,u));
    if (forestCorridor) camera.position.x = T.MathUtils.clamp(camera.position.x,-1.7,1.7);
    camera.lookAt(cameraTarget.fromArray(sample(beat.camera.target,u)));
    framing=null;
    if((directed&&beat.camera.ensemble&&beat.cast.length>=2)||(!directed&&beat.cast.length===2&&['hall',...Object.values(EXTERIORS)].includes(beat.stage))){
      framing=fitPortraitPair(camera,cameraTarget,activeCast.filter(([, ,track])=>track).map(([,rig])=>rig.base.position),
        { medium:beat.camera.framing === 'medium', corridor:forestCorridor });
    }
    if (cutouts) {
      camera.updateMatrixWorld(true);
      for (const [id,,track] of activeCast) cutouts[id].draw(camera,track);
    }
    if(finish)finish.render(scene,camera,cameraTarget);
    else renderer.render(scene,camera);
  }

  return {
    frame,
    stats:()=>({contactError:contactError(),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,...(framing&&{framing})}),
    dispose() {
      const unique = new Set();
      for(const root of [scene,...Object.values(sets)])root.traverse(object=>{
        if(object.material){unique.add(object.material);if(object.material.map)unique.add(object.material.map);}
        if(object.geometry&&!object.geometry.userData.shared)unique.add(object.geometry);
        if(object.skeleton)unique.add(object.skeleton);
      });
      if (cutouts) for (const cutout of Object.values(cutouts)) cutout.dispose();
      for(const material of Object.values(props.phoneMaterials)){material.map?.dispose();material.dispose();}
      for (const resource of unique) resource.dispose();
      finish?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
