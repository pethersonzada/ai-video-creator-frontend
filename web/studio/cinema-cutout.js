// Look development only. Each illustrated piece follows the production rig,
// so the camera, world, poses and events match the other comparisons.
import * as T from 'three';

function texture(draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  draw(canvas.getContext('2d'));
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

function shape(ctx, color, path) {
  ctx.beginPath();
  path();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#312535';
  ctx.stroke();
}

function card(scene, map) {
  const sprite = new T.Sprite(new T.SpriteMaterial({map, alphaTest:.5}));
  scene.add(sprite);
  return sprite;
}

export function createCutout(scene, rig, design) {
  rig.base.traverse(object => { if (object.isMesh) object.visible = false; });
  const top = texture(ctx=>shape(ctx, design.suit, ()=>{
    ctx.moveTo(19,32); ctx.quadraticCurveTo(63,7,109,30);
    ctx.lineTo(102,98); ctx.quadraticCurveTo(58,110,27,100);ctx.closePath();
  }));
  const faces = Object.fromEntries(['focus','fear','surprise','relief','calm','worry'].map(mood=>[
    mood, texture(ctx=>{
      shape(ctx,design.skin,()=>ctx.ellipse(65,68,46,49,.1,0,Math.PI*2));
      shape(ctx,design.hair,()=>{
        ctx.moveTo(20,62);ctx.quadraticCurveTo(8,17,54,12);
        ctx.quadraticCurveTo(103,0,113,53);ctx.lineTo(99,67);
        ctx.lineTo(82,34);ctx.quadraticCurveTo(43,72,20,62);
      });
      for (const x of [48,81]) {
        shape(ctx,'#fff1d7',()=>ctx.ellipse(x,68,11,mood==='surprise'?13:9,0,0,Math.PI*2));
        ctx.beginPath();ctx.ellipse(x+2,69,4,6,0,0,Math.PI*2);
        ctx.fillStyle='#2a2436';ctx.fill();
      }
      ctx.strokeStyle='#513141';ctx.lineWidth=4;ctx.beginPath();
      ctx.moveTo(50,94);ctx.quadraticCurveTo(66,mood==='relief'?110:84,82,94);ctx.stroke();
    }),
  ]));
  const limb = (color, width) => texture(ctx=>shape(ctx,color,()=>{
    ctx.roundRect((128-width)/2,3,width,122,17);
  }));
  const sleeve = limb(design.suit,75), trousers = limb('#3b3a55',78), skin = limb(design.skin,91);
  const body = card(scene,top), face = card(scene,faces.calm);
  const segments = [
    ...rig.arms.flatMap(({shoulder,elbow,wrist})=>[
      [card(scene,sleeve),shoulder,elbow,.34],[card(scene,sleeve),elbow,wrist,.32],[card(scene,skin),wrist,null,.185],
    ]),
    ...rig.legs.flatMap(({hip,knee,ankle})=>[
      [card(scene,trousers),hip,knee,.36],[card(scene,trousers),knee,ankle,.33],[card(scene,trousers),ankle,null,.25],
    ]),
  ];
  const start = new T.Vector3(), end = new T.Vector3(), projectA = new T.Vector3(), projectB = new T.Vector3();
  function draw(camera,track) {
    body.visible = face.visible = Boolean(track);
    for (const [piece] of segments) piece.visible = Boolean(track);
    if (!track) return;
    rig.base.localToWorld(body.position.set(0,1.42,.025));body.scale.set(.84,.98,1);
    rig.head.getWorldPosition(face.position);face.scale.set(.76,.73,1);
    face.material.map = faces[track.mood];
    for (const [piece,from,to,width] of segments) {
      from.getWorldPosition(start);
      if (to) {
        to.getWorldPosition(end);
        piece.position.copy(start).lerp(end,.5);
        piece.scale.set(width,start.distanceTo(end)+.15,1);
        projectA.copy(start).project(camera);projectB.copy(end).project(camera);
        piece.material.rotation = Math.atan2((projectB.x-projectA.x)*camera.aspect,projectA.y-projectB.y);
      } else {
        piece.position.copy(start);piece.scale.set(width,width,1);
      }
    }
  }
  return { draw, dispose:()=>Object.values(faces).forEach(map=>map.dispose()) };
}
