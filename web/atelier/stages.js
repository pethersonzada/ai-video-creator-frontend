import * as T from 'three';
import {canvasArt,shape,rng} from './ink.js';

const cube=new T.BoxGeometry(1,1,1);
const rod=new T.CylinderGeometry(1,1,1,14);
const orb=new T.SphereGeometry(1,40,28);
const leaf=new T.Shape();
leaf.moveTo(0,0);
leaf.quadraticCurveTo(.28,.34,0,.81);
leaf.quadraticCurveTo(-.27,.385,0,0);
const lamina=new T.ShapeGeometry(leaf,5);
const materials=new Map();
function mat(color){
  if(!materials.has(color))materials.set(color,new T.MeshLambertMaterial({color}));
  return materials.get(color);
}
function mesh(group,geometry,color,x,y,z,sx,sy=sx,sz=sx){
  const item=new T.Mesh(geometry,typeof color==='object'?color:mat(color));
  item.position.set(x,y,z);item.scale.set(sx,sy,sz);
  item.castShadow=geometry!==orb;item.receiveShadow=true;
  group.add(item);return item;
}
const box=(g,color,x,y,z,w,h,d)=>mesh(g,cube,color,x,y,z,w,h,d);
function line(g,color,a,b,r){
  const start=new T.Vector3(...a),end=new T.Vector3(...b),diff=end.sub(start),middle=start.clone().addScaledVector(diff,.5);
  const beam=mesh(g,rod,color,...middle.toArray(),r,diff.length(),r);
  beam.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),diff.normalize());
  return beam;
}
function sky(group,style){
  const isPress=style==='press',isWoods=style==='woods',orbit=style==='orbit';
  const texture=canvasArt(960,650,c=>{
    const g=c.createLinearGradient(0,0,0,650);
    g.addColorStop(0,isPress?'#59698c':isWoods?'#182b4b':orbit?'#151933':'#2a3555');
    g.addColorStop(.59,isPress?'#ecb39a':isWoods?'#63878c':orbit?'#232539':'#7f6981');
    g.addColorStop(1,isPress?'#e6bc8e':isWoods?'#7d919b':orbit?'#422a47':'#de9b87');
    c.fillStyle=g;c.fillRect(0,0,960,650);
    const random=rng(486);
    for(let i=0;i<35500;i++){
      const x=random()*960,y=random()*650;c.fillStyle=i%3?'#fff4cf13':'#1e1d3717';
      c.fillRect(x,y,.5+random()*3,1+random()*2.7);
    }
    for(let i=0;i<(orbit?208:110);i++){
      const x=random()*960,y=random()*(orbit?650:350);
      c.fillStyle=i%4?'#ecdaae85':'#fff4d1c0';c.fillRect(x,y,i%8===0?3:1.4,i%10===0?3:1.4);
    }
    if(!orbit){
      shape(c,'M0 411 Q75 378 132 394 Q188 416 254 367 Q290 325 365 331 Q432 346 497 305 Q553 270 620 322 Q673 357 711 343 Q809 324 960 388 L960 650 H0Z',
        isWoods?'#475776':isPress?'#ad8792':'#6d6379',null);
      shape(c,'M0 488 Q107 425 155 466 Q219 502 303 461 Q379 391 425 400 Q535 468 630 470 Q702 416 789 439 Q879 479 960 447 V650 H0Z',
        isWoods?'#344860':isPress?'#7c6d7a':'#4b526a',null);
      for(let i=0;i<28;i++){
        const x=17+i*36,y=386+(Math.sin(i*.46)*25);
        shape(c,'M'+x+' '+(y+17)+' l43 -3 m-24 30 l63 -5 m-46 31 l48 -4',null,'#dbc0a346',1.3);
      }
    }
  });
  const m=new T.Mesh(new T.PlaneGeometry(35,23),new T.MeshBasicMaterial({map:texture,toneMapped:false,depthWrite:false}));
  m.position.set(0,6,-17);m.renderOrder=-2;group.add(m);
}
function plant(g,x,y,z,seed,style='default'){
  const r=rng(seed);
  const shades=style==='dry'?['#9c654d','#ba815d','#916152']:['#3e7271','#4f8580','#6b9b89','#364d63'];
  for(let i=0;i<6;i++){
    const s=(.66+r()*.62),direction=i%2?1:-1;
    const stem=mesh(g,lamina,mat(shades[i%shades.length]),x+(r()-.5)*.16,y,z+(r()-.5)*.19,s,s,s);
    stem.rotation.z=direction*(.08+r()*.87);stem.rotation.y=r()*Math.PI;
    stem.material.side=T.DoubleSide;
  }
}
function tiledFloor(g,color){
  const grid=canvasArt(512,512,c=>{
    c.fillStyle=color;c.fillRect(0,0,512,512);
    const roll=rng(1926);
    for(let i=0;i<145;i++){
      const y=roll()*512,x=roll()*512;
      c.fillStyle=i%3?'#eab99612':'#1e294128';c.fillRect(x,y,2+roll()*42,1+roll()*2);
    }
    for(let yy=0;yy<512;yy+=83){
      c.strokeStyle='#19243b85';c.lineWidth=3;c.beginPath();c.moveTo(0,yy);c.lineTo(512,yy);c.stroke();
      for(let x=-90+(yy%2)*63;x<512;x+=126){
        c.strokeStyle='#19243b70';c.beginPath();c.moveTo(x,yy);c.lineTo(x,yy+82);c.stroke();
      }
    }
  });
  grid.wrapS=grid.wrapT=T.RepeatWrapping;grid.repeat.set(6,6);
  const floor=mesh(g,new T.PlaneGeometry(28,31),new T.MeshLambertMaterial({map:grid}),0,-.012,-5,1);
  floor.rotation.x=-Math.PI/2;floor.castShadow=false;
}
function wall(g,color,x,z,full=false){
  const w=full?5.8:1.45;
  box(g,color,x,1.68,z,w,3.36,.18);
  const random=rng(31+Math.round(x)*12);
  for(let i=0;i<55;i++){
    const h=random()*3.15,y=.1+h,xx=x+(random()-.5)*w*.96;
    box(g,i%3?'#796171':'#a18287',xx,y,z+.111,(random()*.34+.08),.013+random()*.013,.016);
  }
  box(g,'#b58482',x,.17,z+.10,w,.12,.10);
}
function mullions(g,z){
  for(const x of [-4.7,-1.45,1.34,4.46]){
    box(g,'#524b61',x,1.92,z,.27,3.84,.36);
    box(g,'#9b7375',x+.12,1.94,z+.18,.035,3.86,.055);
  }
  box(g,'#694f63',0,3.51,z,10,.28,.40);
  box(g,'#b2837c',0,3.36,z+.185,10,.047,.066);
}
function observatory(g){
  tiledFloor(g,'#837481');
  mullions(g,-3.20);
  for(const x of [-4.7,4.25])wall(g,'#60546a',x,-3.20,false);
  for(let i=0;i<17;i++){
    const x=-5.6+i*.68;
    box(g,'#69536a',x,.53,-3.15,.09,1.06,.10);
  }
  box(g,'#b38d81',0,1.09,-3.15,11.6,.105,.25);
  box(g,'#776676',0,.97,-3.12,11.8,.07,.30);
  box(g,'#c19986',0,.13,-3.13,11.6,.08,.20);
  const platform=mesh(g,rod,'#625369',1.29,.23,-1.50,.62,.44,.62);
  platform.rotation.y=.3;
  mesh(g,rod,'#95828d',1.29,.485,-1.50,.67,.070,.67);
  line(g,'#d09c6a',[1.29,.50,-1.5],[1.29,1.04,-1.5],.071);
  line(g,'#564b65',[.73,.99,-1.06],[2.01,1.85,-2.03],.212);
  line(g,'#b68265',[1.98,1.83,-2.02],[2.20,1.96,-2.18],.27);
  line(g,'#c69b71',[.60,.91,-.98],[.78,1.03,-1.10],.092);
  stand(g,'#81576c',.21,.26);
  for(let i=0;i<15;i++)plant(g,-5.2+i*.71,.16,-2.91,i*3+4);
  for(let i=0;i<5;i++)plant(g,i%2?-2.75:2.5,.03,1.75+(i%3)*.18,53+i,'dry');
  for(const x of [-2.94,2.86]){
    box(g,'#453d55',x,1.024,.36,.28,2.06,.42);
    box(g,'#956779',x+.08,1.004,.55,.041,2.05,.064);
  }
}
function stand(g,color,x,z){
  box(g,color,x,.81,z,.92,.13,.66);
  for(const dx of [-.33,.33])for(const dz of [-.24,.24])box(g,'#514155',x+dx,.37,z+dz,.09,.76,.09);
  box(g,'#e1bda2',x,.876,z,.97,.029,.67);
}
function woods(g){
  tiledFloor(g,'#667970');
  const random=rng(817);
  for(let i=0;i<32;i++){
    const x=(random()-.5)*13,z=-11+random()*9,y=1.4+random()*2.5;
    const thick=.06+.14*random();
    line(g,'#344559',[x,0,z],[x+.13,y+.8,z-.22],thick);
    for(let a=0;a<2;a++){
      const sign=a?1:-1;line(g,'#394e5f',[x,y-(a*.75),z],[x+sign*.61,y+.94-(a*.75),z-.84],thick*.34);
      mesh(g,orb,a?'#4e676e':'#657d79',x+sign*.42,y+.86-a*.45,z-.52,.79,.46,.67);
    }
  }
  for(let i=0;i<34;i++){
    const x=(random()-.5)*10,z=-4.5+random()*6;
    if(Math.abs(x)>.90)plant(g,x,.006,z,i*12+1);
  }
  for(let i=0;i<12;i++)mesh(g,orb,'#59586a',(random()-.5)*9,.12,-2.2+random()*3,.24,.14,.28);
  stand(g,'#856673',.31,.26);
}
function press(g){
  tiledFloor(g,'#9d776d');
  wall(g,'#8c6572',-3.84,-3.55,true);wall(g,'#946a74',4.11,-3.55,true);
  mullions(g,-3.59);
  for(const y of [1.34,1.77,2.20,2.67]){
    box(g,'#5c455a',0,y,-2.82,4.34,.075,.43);
    for(let i=0;i<11;i++){
      const x=i*.37-1.84;
      box(g,i%3?'#c48c71':'#d6a880',x,y+.11,-2.83,.301,.16,.28);
      box(g,'#423750',x,y+.10,-2.676,.25,.018,.021);
    }
  }
  stand(g,'#83546a',.34,.27);
  box(g,'#795160',2.02,.62,-1.02,1.10,1.20,.86);
  box(g,'#a57573',2.01,1.39,-1.02,1.12,.31,.91);
  line(g,'#4a4052',[1.79,1.18,-.86],[1.82,2.05,-.85],.091);
  line(g,'#4a4052',[1.45,2.03,-.85],[2.49,2.03,-.85],.081);
  line(g,'#dab28a',[2.22,1.83,-.85],[2.58,2.26,-.58],.043);
  for(let i=0;i<5;i++)plant(g,i%2?-2.8:2.7,0,1.95+i*.10,28+i,'dry');
}
function batchStage(group){
  const batches=new Map();
  for(const item of group.children){
    if(!item.isMesh||item.material.transparent||item.material.map)continue;
    const key=[item.geometry.uuid,item.material.uuid,item.castShadow,item.receiveShadow].join(':');
    if(!batches.has(key))batches.set(key,[]);
    batches.get(key).push(item);
  }
  for(const items of batches.values()){
    if(items.length<4)continue;
    const [first]=items;
    const batch=new T.InstancedMesh(first.geometry,first.material,items.length);
    batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;
    for(const [index,mesh] of items.entries()){
      mesh.updateMatrix();batch.setMatrixAt(index,mesh.matrix);
      group.remove(mesh);
    }
    batch.computeBoundingSphere();group.add(batch);
  }
}
export function createStage(name){
  const g=new T.Group();sky(g,name);
  if(name==='observatory')observatory(g);
  if(name==='woods')woods(g);
  if(name==='press')press(g);
  batchStage(g);
  return g;
}
function makePlanet(g,id){
  const colors=id==='sun'?['#ffd082','#e48160']:id==='moon'?['#b87f79','#573f59']:['#4c8f9a','#434e76'];
  const map=canvasArt(672,336,c=>{
    const random=rng(37);
    c.fillStyle=colors[0];c.fillRect(0,0,672,336);
    for(let i=0;i<125;i++){
      c.fillStyle=i%3?colors[1]:'#efd6a6';
      c.globalAlpha=.13+random()*.25;
      c.beginPath();c.ellipse(random()*672,random()*336,6+random()*64,4+random()*49,random()*6,0,Math.PI*2);c.fill();
    }
  });
  const earthMaterial=new T.MeshLambertMaterial({map,emissive:id==='sun'?new T.Color('#f8a362'):new T.Color('#372c48'),emissiveIntensity:id==='sun'?.9:.17});
  mesh(g,orb,earthMaterial,0,0,0,id==='earth'?.71:.40);
  if(id==='earth')mesh(g,orb,new T.MeshBasicMaterial({color:'#e79674',transparent:true,opacity:.21,depthWrite:false}),0,0,0,.748);
}
export function createProp(id){
  const g=new T.Group();
  if(id==='rays'){
    for(let i=0;i<8;i++){
      const v=(i-3.5)*.047;
      line(g,'#fee0a0',[-1.86,.46+v,-.14],[-.68,.55+v,-.12],.010);
      line(g,'#f09b7c',[-.68,.55+v,-.12],[.04,.71+v,-.08],.011);
      line(g,'#df7868',[.04,.71+v,-.08],[1.74,.01+v,.36],.011);
    }
    for(let i=0;i<12;i++){
      const v=(i-6)*.15;
      line(g,'#729abb',[-.26,.64,-.10],[-.31+v,.99+Math.abs(v)*.12,.10],.008);
    }
  }else if(id==='lantern'){
    mesh(g,rod,'#603f53',0,-.24,0,.17,.07,.17);
    const glass=new T.MeshLambertMaterial({color:'#f8bc79',emissive:'#ec8057',emissiveIntensity:.58,transparent:false});
    mesh(g,new T.CylinderGeometry(.104,.139,.30,7),glass,0,-.035,0,1);
    mesh(g,new T.ConeGeometry(.18,.13,7),'#5a4357',0,.174,0,1);
    for(const side of [-1,1])line(g,'#785261',[side*.102,.10,.053],[side*.129,-.196,.067],.013);
    mesh(g,new T.TorusGeometry(.070,.013,8,24),'#ad7763',0,.257,0,1);
    line(g,'#995c68',[-.016,.080,.110],[.025,.029,.126],.007);
    line(g,'#995c68',[.025,.029,.126],[.011,-.016,.130],.005);
    line(g,'#995c68',[.011,-.016,.130],[.055,-.057,.122],.006);
    g.userData.glass=glass;
  }else if(['earth','moon','sun'].includes(id))makePlanet(g,id);
  else if(id==='paper'){
    const parchment=canvasArt(290,230,c=>{
      c.fillStyle='#f4cd9b';c.fillRect(0,0,290,230);
      for(let i=0;i<5;i++)shape(c,'M45 '+(80+i*21)+' h'+(197-Math.abs(Math.sin(i*9)*31)),null,'#81576e',4);
      shape(c,'M102 35 H194 M86 51 H207',null,'#704864',7);
    });
    const paper=mesh(g,new T.PlaneGeometry(.52,.42),new T.MeshLambertMaterial({map:parchment,side:T.DoubleSide}),0,0,0,1);
    paper.rotation.x=-.68;
  }else if(id==='type'){
    for(let i=0;i<5;i++){
      box(g,'#573f52',(i-2)*.082,0,0,.071,.12,.14);
      box(g,'#bd957d',(i-2)*.082,.061,0,.049,.015,.084);
    }
  }else if(id==='key'||id==='bent-key'){
    if(id==='bent-key'){
      line(g,'#a9876e',[-.10,0,0],[.025,.0,0],.020);
      line(g,'#a9876e',[.025,0,0],[.11,-.053,0],.020);
    }else line(g,'#c89562',[-.10,0,0],[.11,0,0],.020);
    mesh(g,new T.TorusGeometry(.066,.014,7,22),'#d4a879',-.12,0,0,1);
    box(g,'#c89562',.085,-.042,0,.044,.071,.029);
  }else{
    const lens=new T.MeshLambertMaterial({color:'#d2a1a9',emissive:'#ed8a78',emissiveIntensity:.20});
    mesh(g,orb,lens,0,0,0,.126,.126,.038);
    mesh(g,new T.TorusGeometry(.126,.023,9,31),'#bf916d',0,0,.013,1);
  }
  return g;
}
export function groundShadow(){
  const texture=canvasArt(160,96,c=>{
    const shade=c.createRadialGradient(80,48,3,80,48,73);shade.addColorStop(0,'#211a30ba');shade.addColorStop(.55,'#2519337a');shade.addColorStop(1,'#1b173100');
    c.scale(1,.66);c.fillStyle=shade;c.fillRect(0,0,160,152);
  });
  const mesh=new T.Mesh(new T.PlaneGeometry(.97,.55),new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
  mesh.rotation.x=-Math.PI/2;mesh.position.y=.009;mesh.renderOrder=3;return mesh;
}
