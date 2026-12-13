import * as T from 'three';

const box = new T.BoxGeometry();
const disk = new T.CylinderGeometry(1,1,1,12);
const rock = new T.IcosahedronGeometry(1,1);
const frond = new T.ConeGeometry(1,1,3);
for (const geo of [box,disk,rock,frond]) geo.userData.shared=true;

function random(seed) {
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}

function stock(hex,extra) {
  return new T.MeshStandardMaterial({color:hex,roughness:.82,...extra});
}

function solid(root,geo,mat,x,y,z,sx,sy,sz) {
  const mesh=new T.Mesh(geo,mat);
  mesh.position.set(x,y,z);
  mesh.scale.set(sx,sy,sz);
  root.add(mesh);
  return mesh;
}
const block = (root,...args)=>solid(root,box,...args);

function worn(seed, repeat, shade) {
  const next=random(seed);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle=shade;
  ctx.fillRect(0,0,128,128);
  for(let i=0;i<480;i++){
    const alpha=next()*.17;
    ctx.fillStyle=i%3===0?`rgba(14,24,29,${alpha})`:`rgba(221,224,208,${alpha*.56})`;
    ctx.fillRect(next()*128,next()*128,1+next()*13,1+next()*3);
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.repeat.set(repeat,repeat);
  return texture;
}

function lettering(root, name, x,y,z,width,height) {
  const canvas=document.createElement('canvas');
  canvas.width=384;canvas.height=120;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#283537';ctx.fillRect(0,0,384,120);
  ctx.strokeStyle='#b8a382';ctx.lineWidth=3;ctx.strokeRect(9,9,366,102);
  ctx.fillStyle='#e4ca9b';ctx.font='bold 32px monospace';
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(name,192,60,347);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  block(root,new T.MeshBasicMaterial({map}),x,y,z,width,height,.012);
}

function light(color,intensity=2) {
  const lamp=stock(color,{emissive:color,emissiveIntensity:intensity,roughness:.42});
  lamp.userData.practical={color:lamp.color.clone(),intensity};
  return lamp;
}

function yard(root) {
  const iron=stock(0x243b43,{metalness:.29}), fascia=stock(0x495456,{map:worn(3,3,'#96958a')});
  const gravel=stock(0x667478,{map:worn(219,9,'#939e9a'),roughness:1});
  const walkway=stock(0x526267,{map:worn(29,5,'#a0a7a4'),roughness:.58});
  const grass=[stock(0x556461),stock(0x74846d),stock(0x3d504f)];
  const cliff=[stock(0x273b49),stock(0x385364),stock(0x526a72)];
  const warm=light(0xffb963,2.4), red=light(0xa8302b,2.8), blue=light(0x74bac7,1.03);
  block(root,gravel,0,-.18,-4,40,.31,30);
  block(root,walkway,0,-.045,-4,3.2,.105,21);
  for(let i=0;i<19;i++)block(root,iron,0,.018,3-i*.91,3.18,.012,.025);
  for(const side of [-1,1]){
    block(root,iron,side*1.75,.71,-3.3,.07,.058,15.2);
    block(root,iron,side*1.75,.37,-3.3,.04,.04,15.2);
    for(let n=0;n<8;n++)block(root,iron,side*1.75,.37,3.5-n*2.02,.075,.77,.072);
  }
  const next=random(29);
  for(let n=0;n<88;n++){
    const side=n%2===0?1:-1, x=side*(1.92+next()*5.6), z=4-next()*16, size=.18+next()*.49;
    const plant=solid(root,n%4===0?rock:frond,grass[n%3],x,size*.39,z,size*.48,size,.12+next()*.24);
    plant.rotation.set(next()*.48,next()*6,side*(next()-.4)*.94);
  }
  for(let i=0;i<19;i++){
    const side=i%2===0?1:-1;
    const chunk=solid(root,rock,cliff[i%3],side*(4.5+next()*13),.1+next()*.8,-13-next()*15,1.1+next()*4,1.1+next()*4,2+next()*4);
    chunk.rotation.y=next()*3;
  }
  block(root,fascia,0,1.93,-9.7,5.6,3.85,.31);
  block(root,iron,0,1.22,-9.47,1.39,2.48,.12);
  block(root,warm,0,2.74,-9.43,.97,.12,.10);
  lettering(root,'REPETIDORA 06',0,3.24,-9.52,2.6,.68);
  for(const x of [-1.82,1.82]){
    block(root,iron,x,2.04,-9.46,1.17,1.27,.14);
    block(root,blue,x,2.12,-9.37,.93,.84,.057);
    for(const o of [-.25,0,.25])block(root,iron,x+o,2.12,-9.32,.046,.86,.05);
  }
  block(root,iron,0,4.22,-9.78,6.15,.65,1.24).rotation.z=.018;
  for(const t of [-.72,.72]){
    block(root,iron,3.45+t,3.52,-10.46,.09,7,.095).rotation.z=t*.068;
    for(let i=0;i<6;i++)block(root,iron,3.45,1.52+i*.9,-10.46,1.46,.045,.06).rotation.z=t*.69;
  }
  solid(root,disk,red,3.45,7.22,-10.46,.15,.17,.15);
  for(const [x,z] of [[-2.21,1.61],[2.20,-3.9],[-2.06,-7.6]]){
    block(root,iron,x,1.51,z,.082,3.02,.082);
    block(root,iron,x+(x>0?-.15:.15),2.97,z,.42,.12,.24);
    block(root,warm,x+(x>0?-.15:.15),2.88,z,.28,.052,.145);
  }
}

function control(root) {
  const wall = stock(0x586065,{map:worn(2,4,'#a8a39a')});
  const flooring=stock(0x637071,{map:worn(84,8,'#848e8d'),roughness:.61});
  const rail=stock(0x2b3439,{metalness:.29}), panel=stock(0x425050);
  const rust=stock(0x7f553e), iv=stock(0x988975);
  const blue=light(0x59bfc8,1.65), warm=light(0xff9858,2.2), alarm=light(0xb83026,1.7);
  block(root,flooring,0,-.115,-3,13,.22,17);
  block(root,wall,0,2.21,-6.65,7.1,4.44,.15);
  block(root,wall,-3.55,2.21,-3.35,.15,4.44,6.75);
  block(root,wall,3.55,2.21,-3.35,.15,4.44,6.75);
  for(const x of [-3.38,3.38]){
    block(root,rail,x,.91,-3.52,.1,.065,6.1);
    block(root,rail,x,2.57,-3.52,.13,.10,6.1);
  }
  for (let i=0;i<11;i++)block(root,rail,0,-.002,1-i*.71,6.9,.008,.018);
  for(let i=0;i<5;i++){
    const x=-2.4+i*1.17;
    block(root,rail,x,2.09,-6.45,1.02,3.55,.45);
    block(root,panel,x,2.38,-6.20,.91,2.55,.15);
    block(root,blue,x,2.63,-6.10,.64,.38,.045);
    for(let n=0;n<5;n++)block(root,n%3===0?warm:blue,x-.28+n*.13,2.24,-6.08,.051,.061,.04);
    for(let n=0;n<7;n++)block(root,rail,x,1.01+n*.082,-6.08,.72,.021,.03);
  }
  lettering(root,'SINAL COSTEIRO',0,3.93,-6.45,2.72,.48);
  for(let n=0;n<7;n++){
    const z=.3-n*.86;
    block(root,rail,0,3.73,z,6.68,.22,.14);
    if(n%2===0)block(root,n===2?alarm:warm,0,3.60,z,2.1,.039,.10);
  }
  for(const x of [-2.98,2.98]){
    block(root,rust,x,.73,-2.04,.84,1.46,1.46);
    block(root,rail,x,1.45,-2.04,.92,.1,1.55);
    for(let k=0;k<4;k++)block(root,iv,x,1.18-k*.22,-1.29,.70,.025,.040);
    block(root,rail,x,.43,-.48,.66,.86,.66);
    block(root,rail,x*.92,1.06,-4.7,.34,2.18,.75);
  }
  block(root,rail,-1.87,.12,-2.81,.66,.29,2.55);
  block(root,rail,2.05,.12,-3.82,.72,.29,2.20);
}

export function buildRelayStage(root,stage) {
  if(stage==='relay-yard') yard(root);
  else if(stage==='relay-control') control(root);
  else return false;
  return true;
}

export const RELAY_LOOKS = {
  'relay-yard': {sky:0x406475,key:0xefd9bc,rim:0x76c6e3,fill:0xaac8da,ground:0x4e3f37,accent:0xffb772,exposure:1.28,keyPower:2.10,rimPower:2.45,ambient:1.49,fogNear:5.1,fogFar:31},
  'relay-control': {sky:0x254249,key:0xffdbaf,rim:0x72b8cd,fill:0xb9d6d0,ground:0x573d36,accent:0xffa66b,exposure:1.26,keyPower:2.28,rimPower:2.49,ambient:1.38,fogNear:4.8,fogFar:17},
};
