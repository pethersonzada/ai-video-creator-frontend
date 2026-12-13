import * as T from 'three';
import { EXTERIORS } from './cinema-director.js';

const box=new T.BoxGeometry(), rock=new T.IcosahedronGeometry(1,1), low=new T.IcosahedronGeometry(1,0);
const cylinder=new T.CylinderGeometry(.78,1,1,9), cone=new T.ConeGeometry(1,1,9), sphere=new T.SphereGeometry(1,16,10);
const ring=new T.TorusGeometry(1,.075,8,24);
for (const geometry of [box, rock, low, cylinder, cone, sphere, ring]) geometry.userData.shared = true;

const mat=(color,opts={})=>new T.MeshStandardMaterial({color,roughness:.85,...opts});
const emissive=(color)=>new T.MeshBasicMaterial({color});
function put(parent,geometry,material,x,y,z,sx,sy=sx,sz=sx){
 const m=new T.Mesh(geometry,material);m.position.set(x,y,z);m.scale.set(sx,sy,sz);parent.add(m);return m;
}
function base(parent,color){put(parent,box,mat(color),0,-.16,-7,34,.31,32);}
function sides(){
 // Authored corridor: leave x=-1.8..1.8 clear for actor motion and camera tracks.
 const layout=[];
 for(let i=0;i<7;i++)for(const side of [-1,1])layout.push({x:side*(2.7+(i*7%4)*.64),z:1.8-i*2.42+(side>0?.45:0),i,side});
 return layout;
}
export function buildCinemaStage(parent,stage){
 if(!Object.values(EXTERIORS).includes(stage))return false;
 const locations=sides();
 if(stage==='forest-path'){
  base(parent,0x355243);
  const trunk=mat(0x725146), bark=mat(0x4c3733), crown=mat(0x345d47), young=mat(0x759654);
  const fern=mat(0x457553), moss=mat(0x8c9d65), path=mat(0x87735a), stone=mat(0x5b7469);
  put(parent,box,path,0,.003,-6,2.5,.028,19);
  for (let i=0; i<21; i++) {
    const side = i%2 ? 1 : -1, z = 1.7 - .71*i;
    put(parent,low,stone,side*(1.23+(i%4)*.085),.046,z,.16+(i%3)*.074,.077,.206).rotation.y=i*1.64;
    if (i%3===0) put(parent,low,moss,side*1.13,.022,z-.17,.18,.032,.32);
  }
  for(const {x,z,i,side} of locations){
    const h=4.65+(i*3%5)*.59, edge=x+side*.56;
    put(parent,cylinder,trunk,edge,h/2,z,.25,h,.31).rotation.z=side*.054;
    put(parent,cylinder,bark,edge+.13,h*.48,z+.15,.074,h*.72,.085).rotation.z=side*.075;
    put(parent,cylinder,trunk,edge+side*.32,h*.73,z,.119,h*.39,.123).rotation.z=-side*.42;
    put(parent,rock,crown,edge,h+.06,z,1.36,1.04,1.21).rotation.y=i*1.11;
    put(parent,rock,young,edge+side*.78,h+.53,z-.43,.98,1.07,1.09);
    for(let k=0;k<5;k++){
      const blade=put(parent,cone,k%3?fern:moss,x-side*.53,.21+(k%2)*.088,z+k*.18,.21,.54,.115);
      blade.rotation.z=side*(k-2)*.34;
    }
    if(i%3===1){
      put(parent,low,stone,x-side*.26,.244,z-.39,.58,.35,.52);
      put(parent,low,moss,x-side*.28,.417,z-.42,.43,.15,.41);
    }
  }
  const far=mat(0x416452), fernShadow=mat(0x364f50);
  for(let i=0;i<14;i++){
    const x=(i%2?1:-1)*(2.95+(i*5%7)*.65), z=-6.8-i*.74, h=4.9+i%4;
    put(parent,cylinder,fernShadow,x,h/2,z,.13,h,.14);
    put(parent,rock,far,x,h,z,1.22,1.43,1.1);
  }
  for (const side of [-1,1]) {
    const boulder=put(parent,rock,stone,side*2.16,.34,.64,.66,.49,.81);
    boulder.rotation.y=side*.65;
    put(parent,rock,moss,side*2.18,.56,.66,.55,.31,.63);
  }
 }else if(stage==='desert-ruins'){
  base(parent,0xb77c55);
  const sand=mat(0xc68c61),stone=mat(0xd4a77c),dark=mat(0x986a56),band=mat(0x865441),sun=emissive(0xffda91);
  put(parent,sphere,sun,-6.2,7.5,-20,2.25);
  for(const {x,z,i,side} of locations){
   if(i%2===0){
    const h=1.8+(i%3)*.6;
    put(parent,box,stone,x,h/2,z,.66,h,.64);
    put(parent,box,dark,x,.17,z,.91,.35,.86);
    put(parent,box,band,x,h-.12,z,.82,.16,.82);
    put(parent,box,stone,x,h+.08,z,.93,.22,.91);
   }else put(parent,rock,sand,x+side*1.1,.12,z,1.8,.61,1.5);
  }
  put(parent,ring,stone,0,2.8,-14,2.2,2.0,.63);
  for(const x of [-2.1,2.1])put(parent,box,dark,x,1.6,-14,.65,3.2,.75);
 }else if(stage==='lunar-ridge'){
  base(parent,0x575572);
  const dust=mat(0x7e7893),dark=mat(0x35344b),metal=mat(0xa8acc7,{metalness:.25}),solar=mat(0x335b83,{metalness:.3}),light=emissive(0x91ebff);
  put(parent,sphere,mat(0x758bb6),-7,7,-26,4.1);
  put(parent,ring,mat(0xb0a2cc),-7,7,-26,5.8,2.0,1).rotation.set(.5,.4,.25);
  for(const {x,z,i,side} of locations){
   put(parent,low,i%2?dark:dust,x,.31,z,.65+(i%3)*.22,.46,.78);
   if(i===2||i===5){
    put(parent,cylinder,metal,x,.85,z,.075,1.7,.075);
    const panel=put(parent,box,solar,x,1.7,z,1.15,.045,.78);panel.rotation.z=side*.3;
    put(parent,box,light,x,1.79,z,.14,.05,.18);
   }
  }
  put(parent,sphere,dust,0,-.29,-16,5.4,.65,3.8);
 }else if(stage==='lab-workbench'){
  base(parent,0x496172);
  const floor=mat(0x667f8d),metal=mat(0x536875,{metalness:.32}),black=mat(0x283648),panel=mat(0x94abb6),glow=emissive(0x72e8df);
  for(let i=0;i<10;i++)put(parent,box,floor,0,.006,1.4-i*1.55,2.55,.025,1.48);
  for(const {x,z,i,side} of locations){
   put(parent,box,panel,side*4.15,1.9,z,.2,3.8,2.45);
   if(i%2===0){
    put(parent,box,metal,x,.83,z,.87,1.65,1.23);
    put(parent,box,black,x,1.72,z,.98,.12,1.4);
    put(parent,box,glow,x-side*.32,1.48,z,.03,.22,.64);
    put(parent,cylinder,metal,x,2.06,z,.20,.52,.20);
   }else{
    put(parent,box,black,x,1.6,z,.24,2.9,.96);
    for(let k=0;k<3;k++)put(parent,box,glow,x-side*.14,1.05+k*.47,z,.035,.15,.64);
   }
  }
  put(parent,box,panel,0,2,-15.6,8.3,4,.18);
  put(parent,ring,glow,0,2.12,-15.45,1.65);
 }else if(stage==='reef-dock'){
  base(parent,0x235564);
  const sand=mat(0x437681),stone=mat(0x356576),coral=mat(0xe88978),sea=mat(0x408b78),metal=mat(0x568b95,{metalness:.25}),glow=emissive(0x8bead3);
  put(parent,box,stone,0,.02,-6,2.8,.16,18);
  for(const {x,z,i,side} of locations){
   put(parent,rock,sand,x,.27,z,.72,.44,.78);
   for(let k=0;k<3;k++){
    const c=put(parent,cylinder,k%2?sea:coral,x+side*k*.24,.56+k*.13,z+k*.16,.082,.87+k*.24,.09);c.rotation.z=side*(.12+k*.19);
    put(parent,sphere,k%2?sea:coral,x+side*k*.24,.99+k*.24,z+k*.16,.13,.18,.13);
   }
   if(i%3===0){
    put(parent,cylinder,metal,side*1.85,.85,z,.09,1.7,.09);
    put(parent,sphere,glow,side*1.85,1.71,z,.13);
   }
  }
  put(parent,ring,metal,0,2.6,-13.7,2.4,2.2,.7);
 }
 return true;
}
