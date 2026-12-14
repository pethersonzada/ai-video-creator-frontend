import * as T from 'three';
import {armIK,beat,locate,smooth} from './plan.js';

export function canvasArt(width,height,paint){
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');paint(ctx);
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}
export function shape(ctx,path,fill,stroke='#26243e',width=3){
  const form=new Path2D(path);
  if(fill){ctx.fillStyle=fill;ctx.fill(form);}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke(form);}
  return form;
}
export function rng(seed){
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}
function fillGradient(ctx,a,b,y0=-70,y1=95){
  const g=ctx.createLinearGradient(-32,y0,35,y1);g.addColorStop(0,a);g.addColorStop(1,b);return g;
}
function tooth(ctx,form,width,height,seed=47,count=2700){
  const random=rng(seed);
  ctx.save();ctx.clip(form);
  for(let i=0;i<count;i++){
    const x=(random()-.5)*width, y=(random()-.5)*height;
    ctx.fillStyle=i%3===0?'#1c1d4025':'#ffeccb20';
    ctx.fillRect(x,y,.6+random()*1.7,.42+random()*1.02);
  }
  ctx.restore();
}
function art(w,h,paint){return canvasArt(w,h,ctx=>{ctx.translate(w/2,h/2);paint(ctx);});}
function card(map,w,h,z,lit){
  const type=lit?T.MeshLambertMaterial:T.MeshBasicMaterial;
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new type({map,transparent:true,depthWrite:false,
    side:T.DoubleSide,alphaTest:.02,toneMapped:false}));
  if(lit){
    mesh.material.emissive.set('#efe0d6');
    mesh.material.emissiveMap=map;
    mesh.material.emissiveIntensity=.32;
  }
  mesh.position.z=z;
  // Transparent cards sort by authored anatomical layer inside one actor.
  mesh.renderOrder=40+Math.round(z*100);
  return mesh;
}

function costume(p){
  return art(244,278,ctx=>{
    const cloth='M-39 -111 Q-9 -123 23 -113 L55 -102 Q78 -91 76 -61 Q57 -18 58 15 L77 102 Q9 131 -62 108 L-50 43 Q-57 8 -72 -26 Q-98 -72 -73 -91Z';
    const cut=shape(ctx,cloth,fillGradient(ctx,p.coat,p.coatDark,-91,130),undefined,4);
    shape(ctx,'M-71 -77 Q-52 -39 -50 34 L-65 100 Q-30 124 5 117 Q-24 80 -21 22 L-30 -66Z','#362d4a48',null);
    shape(ctx,'M-53 -91 Q18 -59 63 -93 L61 -71 Q9 -44 -52 -65Z',p.accent);
    shape(ctx,'M9 -60 Q-5 -3 8 72 L9 110',null,'#42334f',3);
    shape(ctx,'M-40 46 L-11 42 L-10 73 Q-22 82 -39 75Z',p.coatDark,'#523952',3);
    shape(ctx,'M31 40 L59 38 L60 68 Q52 72 34 72Z',p.coatDark,'#523952',3);
    shape(ctx,'M-61 84 Q-3 106 66 84 M-63 91 Q5 112 69 91',null,p.accent,2);
    shape(ctx,'M18 -43 L41 -37 L41 -22 L18 -26Z',p.accent,'#55384b',2);
    for(let i=0;i<4;i++)shape(ctx,'M-5 '+(-30+i*21)+' l5 1 l1 4 l-6 -1Z',p.accent,null);
    if(p.style==='scarf'||p.style==='braids'){
      shape(ctx,'M-42 -113 Q-17 -127 16 -113 L27 -95 L8 -79 L-4 -98 L-38 -84Z','#e67c63');
      shape(ctx,'M-20 -96 Q-5 -87 -19 -28 L-36 -55 L-37 -100Z','#b24b58');
    }
    tooth(ctx,cut,244,260,103,4200);
  });
}

function face(p){
  return art(256,262,ctx=>{
    const angular=p.style==='cap'||p.style==='crest';
    const contour=angular?'M-77 -61 Q-65 -107 7 -105 Q81 -108 91 -54 Q105 12 81 45 Q69 82 15 103 Q-38 92 -68 55 Q-96 21 -77 -61Z':
      'M-80 -48 Q-76 -99 -15 -106 Q51 -112 78 -75 Q97 -43 87 -14 L102 8 Q105 17 90 21 Q88 57 66 73 L38 91 Q19 102 -10 91 Q-66 77 -79 27 Q-98 -3 -80 -48Z';
    const form=shape(ctx,contour,fillGradient(ctx,p.skin,p.shade,-85,120),undefined,4);
    shape(ctx,'M-80 1 Q-82 -32 -61 -20 Q-42 -8 -52 20 Q-69 40 -77 24Z',p.skin);
    shape(ctx,'M-73 -6 Q-64 -20 -57 -7 L-66 8',null,p.shade,3);
    shape(ctx,'M-69 36 Q-46 71 -1 80 Q25 90 49 76 L38 96 Q-38 109 -69 61Z','#3e2b4b39',null);
    shape(ctx,'M28 13 Q48 4 67 15 Q57 29 36 24Z','#f693715c',null);
    shape(ctx,'M67 -13 Q73 0 85 8 Q80 16 65 15',null,p.shade,2.9);
    if(p.style==='cap')shape(ctx,'M-31 49 Q-3 60 13 53 Q47 36 78 42 Q73 70 41 89 Q1 101 -29 74Z','#48334077',null);
    tooth(ctx,form,256,260,515,3650);
    const random=rng(12);
    for(let i=0;i<18;i++){
      ctx.fillStyle='#4b374b60';ctx.beginPath();ctx.ellipse(34+random()*31,16+random()*12,1.1+random()*1.3,.9,0,0,Math.PI*2);ctx.fill();
    }
  });
}
function hair(p){
  return art(280,282,ctx=>{
    const path=p.style==='scarf'?'M-108 42 Q-117 -27 -93 -68 Q-71 -116 -6 -116 Q59 -118 91 -81 L95 -56 Q68 -67 44 -57 Q14 -36 -34 -35 Q-38 18 -70 24 L-77 55 Q-104 73 -108 42Z':
      p.style==='braids'?'M-100 33 Q-114 -52 -76 -93 Q-55 -125 19 -113 Q66 -109 88 -67 L85 -44 Q34 -63 8 -51 Q-18 -32 -52 -27 L-59 66 Q-91 79 -100 33Z':
      'M-83 -32 Q-108 -52 -86 -84 Q-67 -129 43 -114 Q91 -111 107 -75 L118 -49 Q93 -39 67 -49 Q30 -65 -30 -43 L-56 -8 L-68 11Z';
    const form=shape(ctx,path,fillGradient(ctx,p.shine,p.hair,-110,40),undefined,4.7);
    shape(ctx,'M-85 -46 Q-52 -99 25 -100 Q64 -103 89 -78 M-59 -50 Q-33 -82 24 -84 Q55 -87 78 -77 M-81 -17 Q-74 -45 -54 -64',null,p.shine,2.4);
    if(p.style==='cap'){
      shape(ctx,'M-96 -81 Q-39 -137 60 -112 L107 -73 Q41 -92 -33 -68 L-93 -59Z','#49596e');
      shape(ctx,'M-56 -92 Q11 -116 63 -101',null,'#ab8e7a',2.5);
    }
    if(p.style==='scarf')shape(ctx,'M-109 -39 Q-104 -103 -29 -120 Q33 -130 74 -100 Q10 -112 -36 -78 Q-65 -52 -84 -10Z','#bb5a68');
    tooth(ctx,form,280,268,933,3200);
  });
}
function tail(p){
  return art(126,180,ctx=>{
    const tone=p.style==='scarf'?'#b75765':p.hair;
    shape(ctx,'M-62 -66 Q-24 -86 13 -67 Q53 -41 57 2 Q17 -10 10 70 L-4 49 L-19 67 Q-19 19 -58 0Z',tone);
    shape(ctx,'M-55 -59 Q-17 -55 13 -28 Q-24 -33 -30 -5',null,p.shine,2);
  });
}
function limb(p,kind){
  const leg=kind==='leg';
  return art(116,248,ctx=>{
    const form=shape(ctx,'M-40 -107 Q0 -125 40 -101 Q33 -35 30 21 L23 106 Q-9 125 -32 97 Q-29 47 -39 -16Z',
      fillGradient(ctx,leg?p.pants:p.coat,leg?'#22243a':p.coatDark,-115,90),undefined,5);
    shape(ctx,'M-30 79 Q-2 91 28 75 L27 91 Q0 108 -29 97Z',leg?'#53435a':p.accent,null);
    shape(ctx,'M20 -75 Q5 -23 14 25 L12 70',null,leg?'#62516a85':'#ffe6a77c',2.8);
    tooth(ctx,form,116,245,89,1200);
  });
}
function hand(p,closed){
  return art(164,164,ctx=>{
    const contour=closed?'M-43 61 Q-61 31 -53 -7 L-41 -36 Q-26 -43 -17 -32 Q-14 -56 1 -56 Q13 -56 18 -43 Q31 -53 45 -40 L57 -13 Q72 20 49 44 L9 64Z':
      'M-41 61 Q-56 27 -53 5 L-61 -24 Q-59 -41 -43 -33 L-23 -9 L-17 -60 Q-12 -73 -1 -64 L3 -27 L12 -68 Q21 -78 28 -66 L26 -25 L39 -55 Q51 -63 56 -51 L44 -16 L59 -31 Q72 -36 71 -20 L58 21 Q46 51 23 63Z';
    const form=shape(ctx,contour,fillGradient(ctx,p.skin,p.shade,-65,77),undefined,5);
    shape(ctx,closed?'M-15 -25 Q1 -12 -2 5 M18 -36 Q25 -22 22 -10 M-31 24 Q-8 12 3 33':'M-27 12 Q-1 -1 21 15 M-13 38 Q5 31 29 36',null,p.shade,3);
    tooth(ctx,form,164,164,27,950);
  });
}
function feature(kind,p){
  return art(kind==='brow'?120:104,80,ctx=>{
    if(kind==='eye'){
      shape(ctx,'M-44 2 Q-21 -23 12 -19 Q31 -14 42 1 Q18 21 -4 21 Q-29 19 -44 2Z','#f6d6a5','#472f42',5);
      shape(ctx,'M-43 2 Q-23 -20 13 -18 Q33 -12 42 1',null,'#27243a',6);
    }else if(kind==='iris'){
      shape(ctx,'M17 -1 A15 17 0 1 1 -13 -1 A15 17 0 1 1 17 -1','#664554','#342b43',3);
      shape(ctx,'M9 0 A8 11 0 1 1 -7 0 A8 11 0 1 1 9 0','#28253b',null);
      shape(ctx,'M1 -8 A3.3 3.3 0 1 1 -6 -8 A3.3 3.3 0 1 1 1 -8','#fff2ca',null);
    }else if(kind==='brow')shape(ctx,'M-51 4 Q-33 -14 -1 -13 Q28 -14 47 -3 Q23 -4 -4 0 Q-27 4 -51 10Z',p.hair,null);
    else if(kind==='mouth')shape(ctx,'M-39 -1 Q-11 -17 11 -12 Q27 -14 39 -5 Q25 24 4 27 Q-20 26 -39 -1Z','#482d46','#77384b',4.5);
    else if(kind==='lips')shape(ctx,'M-40 0 Q-10 10 11 5 Q30 2 39 -8',null,p.shade,5);
  });
}

function align(mesh,a,b,yBias=0){
  const x=b[0]-a[0], y=b[1]-a[1];
  mesh.position.x=(a[0]+b[0])/2;
  mesh.position.y=(a[1]+b[1])/2+yBias;
  mesh.rotation.z=Math.atan2(-x,y);
  mesh.scale.y=Math.hypot(x,y)/mesh.geometry.parameters.height+.12;
}

export function makeInkActor(p,architecture,{singlePassCards=false}={}){
  const root=new T.Group(), torso=new T.Group(), head=new T.Group();
  const hybrid=architecture==='hybrid';
  const lit=hybrid;
  const layers=[];
  const piece=(texture,w,h,x,y,z,parent=root,litMaterial=lit)=>{
    const mesh=card(texture,w,h,z,litMaterial);
    // Planar cards have one visible face per draw. Retain both-sided shading,
    // skip the redundant transparent back/front pass only for offline capture.
    if(singlePassCards)mesh.material.forceSinglePass=true;
    mesh.position.x=x;mesh.position.y=y;
    parent.add(mesh);layers.push(mesh);return mesh;
  };
  root.add(torso);torso.add(head);
  torso.position.y=1.14;head.position.set(.015,.60,0);
  if(hybrid){
    // A painted rear layer has separate thickness, light response and occlusion.
    piece(costume(p),.85,1.03,-.044,.014,-.082,torso).material.color.set('#817797');
    piece(tail(p),.39,.51,-.27,-.025,-.088,head);
  }
  piece(costume(p),.85,1.03,0,0,.02,torso);
  piece(face(p),.76,.78,0,0,.05,head);
  piece(hair(p),.83,.83,-.013,.014,.118,head);
  const loose=piece(tail(p),.34,.48,-.269,-.035,.123,head);
  const eyes=[-.08,.093].map((x,idx)=>{
    const g=new T.Group();head.add(g);g.position.set(x+.046,.024,.129+(idx?.002:0));
    const eye=piece(feature('eye',p),.143,.103,0,0,.001,g,false);eye.renderOrder=55;
    const iris=piece(feature('iris',p),.098,.075,.003,0,.008,g,false);iris.renderOrder=56;
    const brow=piece(feature('brow',p),.16,.112,x+.047,.101,.151,head,false);
    return {g,iris,brow};
  });
  const mouth=piece(feature('mouth',p),.12,.115,.092,-.109,.153,head,false);
  const lips=piece(feature('lips',p),.12,.115,.092,-.107,.154,head,false);
  const legMap=limb(p,'leg'),armMap=limb(p,'arm'),openMap=hand(p,false),closedMap=hand(p,true);
  const legs=[-1,1].map(side=>{
    const upper=piece(legMap,.24,.45,0,0,-.040+side*.022);
    const lower=piece(legMap,.22,.43,0,0,-.040+side*.022);
    const shoe=piece(art(160,94,ctx=>{
      shape(ctx,'M-56 -29 L9 -31 Q6 -7 62 3 Q78 11 65 31 L-57 33 Q-67 22 -56 -29Z','#343146');
      shape(ctx,'M-58 23 L68 23 L64 35 L-57 36Z','#c78563');
    }),.28,.15,0,.07,-.04+side*.022);
    return {upper,lower,shoe,side};
  });
  const arms=[-1,1].map(side=>{
    const z=side===1?.211:-.022;
    return {side,upper:piece(armMap,.23,.39,0,0,z),lower:piece(armMap,.20,.37,0,0,z+.006),
      palm:piece(openMap,.19,.19,0,0,z+.014),openMap,closedMap};
  });
  root.scale.x=p.build;
  const baseColor=new T.Color();
  return {root,layers,pose(track,u,time,target,talking,mouthInput,viewAngle=0){
    const base=locate(track,u);
    root.position.fromArray(base);
    const sign=track.side;
    root.scale.x=p.build*sign;
    root.rotation.y=hybrid?Math.max(-.35,Math.min(.35,viewAngle*.27)):0;
    const impulse=beat(u,track.act);
    const motion=track.to?Math.hypot(base[0]-track.at[0],base[2]-track.at[2]):0;
    const walking=track.act==='walk';
    const jolt=track.act==='startle';
    const breath=Math.sin(time*2.66)*.013;
    torso.rotation.z=(-.08*impulse.anticipate+(jolt?.23:-.10)*impulse.action-.082*impulse.recoil)*sign;
    torso.position.y=1.14+breath-(jolt?.085:.039)*impulse.anticipate+(walking?Math.sin(motion*12)**2*.040:0);
    head.rotation.z=-torso.rotation.z*.46+impulse.anticipate*.11-impulse.action*.10;
    head.position.y=.60+breath*.38+(jolt?.064:0)*impulse.action;
    loose.rotation.z=Math.sin(time*3.1+.5)*.095+torso.rotation.z*.82-impulse.recoil*.20;
    for(const leg of legs){
      const gait=motion/.82+(leg.side===1?.5:0);
      const stride=gait%1;
      const strideMix=walking?smooth(u,0,.12)*(1-smooth(u,.87,1)):0;
      const offset=walking?(stride<.59?.19-stride*.64:-.19+smooth(stride,.59,1)*.38)*strideMix:0;
      const lift=walking&&stride>.59?Math.sin(Math.PI*smooth(stride,.59,1))*.16*strideMix:0;
      const shoe=[leg.side*.19+offset,.088+lift];
      const hip=[leg.side*.14+.02*Math.sin(time*2.8),.817+(torso.position.y-1.14)*.55];
      const solved=armIK(hip,shoe,.39,.37,leg.side);
      align(leg.upper,hip,solved.elbow);align(leg.lower,solved.elbow,solved.end);
      leg.shoe.position.set(...shoe,leg.shoe.position.z);
      leg.shoe.rotation.z=lift*.75;
    }
    const reach=['take','join'].includes(track.act)&&target!==null;
    const gaze=target?Math.max(-1,Math.min(1,sign*(target[0]-base[0])*.7)):0;
    const blinkPhase=(time+.84)%4.19;
    const blink=1-(1-Math.abs(Math.min(1,blinkPhase/.13)*2-1))*.97;
    for(const [i,{g,iris,brow}] of eyes.entries()){
      g.scale.y=Math.max(.075,blink*(1+(jolt?.47:.13)*impulse.action));
      iris.position.x=.005+gaze*.018;
      iris.position.y=reach?-impulse.action*.013:.001;
      brow.rotation.z=(i?1:-1)*((jolt?.38:.21)*impulse.anticipate-.23*impulse.action);
      brow.position.y=.10+(jolt?.031:.012)*impulse.action+(i?.003:0);
    }
    const open=talking?mouthInput:((jolt||track.act==='discover')?.16+.43*impulse.action:.05);
    mouth.visible=open>.17;lips.visible=!mouth.visible;
    mouth.scale.y=.19+open*.83;
    mouth.scale.x=track.act==='resolve'?1.23:.87+open*.25;
    lips.rotation.z=track.act==='resolve'?.16*impulse.action:0;
    let miss=0;
    for(const arm of arms){
      const shoulder=[arm.side*.26,1.46+(torso.position.y-1.14)];
      const targetLocal=reach?[(target[0]-base[0])/(p.build*sign),target[1]-base[1]]:null;
      const gesture=arm.side===1&&(reach||['point','speak','startle'].includes(track.act));
      const natural=[arm.side*(.32+impulse.anticipate*.06), .89+(jolt?.23:.07)*impulse.action];
      if(walking){natural[0]+=Math.sin(motion/.82*Math.PI*2)*arm.side*.17;natural[1]+=.065;}
      const handMix=reach?impulse.grip:gesture?impulse.action:0;
      const endpoint=gesture?(targetLocal??[.45,1.35]):natural;
      const destination=natural.map((n,i)=>n+(endpoint[i]-n)*handMix);
      const solved=armIK(shoulder,destination,.38,.37,arm.side);
      align(arm.upper,shoulder,solved.elbow);align(arm.lower,solved.elbow,solved.end);
      arm.palm.position.x=solved.end[0];arm.palm.position.y=solved.end[1];arm.palm.rotation.z=(gesture?-.93:.23)*arm.side*handMix;
      const map=reach&&arm.side===1&&handMix>.75?arm.closedMap:arm.openMap;
      if(arm.palm.material.map!==map){arm.palm.material.map=map;arm.palm.material.needsUpdate=true;}
      if(reach&&arm.side===1&&handMix>.92)miss=solved.miss;
    }
    if(hybrid){
      const illumination=target&&track.target==='lantern'?.90+.10*impulse.action:1;
      baseColor.setRGB(1,illumination,illumination*.99);
      for(const layer of layers)if(layer.material.isMeshLambertMaterial)layer.material.color.copy(baseColor);
    }
    return miss;
  }};
}
