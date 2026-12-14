export const STAGES=['observatory','woods','press','orbit'];
export const CUTS=['wide','medium','close','detail','reverse'];
export const ACTS=['rest','walk','discover','take','join','hold','point','startle','listen','speak','resolve'];
export const PROPS=['lantern','lens','moon','earth','sun','rays','type','paper','key','bent-key'];
export const IDENTITIES={
  lia:{name:'Lia',skin:'#b7674f',shade:'#794052',hair:'#20283a',shine:'#343951',coat:'#d3a34e',coatDark:'#993e49',accent:'#f4cc81',pants:'#3b3955',build:.88,style:'scarf'},
  nico:{name:'Nico',skin:'#b07b62',shade:'#674356',hair:'#33304a',shine:'#756269',coat:'#558a86',coatDark:'#2b5359',accent:'#ffd49a',pants:'#352a42',build:1.13,style:'cap'},
  ina:{name:'Ina',skin:'#98655e',shade:'#573849',hair:'#282535',shine:'#664b57',coat:'#af5261',coatDark:'#723e65',accent:'#f7ba85',pants:'#392c4a',build:1.03,style:'braids'},
  teo:{name:'Teo',skin:'#c48b6d',shade:'#784859',hair:'#332a38',shine:'#614354',coat:'#778eb2',coatDark:'#45496a',accent:'#f6cb7e',pants:'#292d45',build:.93,style:'crest'},
};
const point=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<35);
const validString=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\r\n]/.test(v);
export function compilePlan(value){
  if(value?.version!=='atelier-1'||!validString(value.title,75)||!value.title.trim()||
      !Array.isArray(value.shots)||!value.shots.length||value.shots.length>32)throw Error('Storyboard de ateliê inválido');
  const profiles={...IDENTITIES,...value.profiles};
  let cursor=0;
  const shots=value.shots.map((shot,index)=>{
    const {stage,cut,seconds,speaker,caption='',focus,cast=[],props=[],motion='locked',
      light,lightTo,lightAt,cameraSide,cameraPush,ensemble}=shot??{};
    const fail=()=>{throw Error('Plano inválido '+(index+1));};
    if(!STAGES.includes(stage)||!CUTS.includes(cut)||!Number.isFinite(seconds)||seconds<.65||seconds>14||
       !validString(caption,310)||!['locked','dolly','lateral'].includes(motion)||
       !Array.isArray(cast)||cast.length>4||!Array.isArray(props)||props.length>8)fail();
    const lights=['work','emergency','blackout','signal'];
    if(light!==undefined&&!lights.includes(light)||
       lightTo!==undefined&&(!light||!lights.includes(lightTo)||!Number.isFinite(lightAt)||lightAt<=0||lightAt>=.92)||
       lightTo===undefined&&lightAt!==undefined||
       cameraSide!==undefined&&(!Number.isFinite(cameraSide)||Math.abs(cameraSide)>1)||
       cameraPush!==undefined&&(!Number.isFinite(cameraPush)||Math.abs(cameraPush)>.35)||
       ensemble!==undefined&&typeof ensemble!=='boolean')fail();
    const ids=new Set();
    const actors=cast.map(({id,at,to,act='rest',target,side=1})=>{
      if(ids.has(id)||!Object.hasOwn(profiles,id)||!point(at)||(to!==undefined&&!point(to))||!ACTS.includes(act)||![-1,1].includes(side))fail();
      ids.add(id);
      return {id,at,to,act,target,side};
    });
    const items=props.map(({id,at,state='still'})=>{
      if(ids.has(id)||!PROPS.includes(id)||!point(at)||!['still','lit','dim','slide','turn','ignite','extinguish'].includes(state))fail();
      ids.add(id);
      return {id,at,state};
    });
    if(!ids.has(focus)||actors.some(a=>a.target!==undefined&&!ids.has(a.target))||
       speaker!==undefined&&speaker!=='narrator'&&!actors.some(a=>a.id===speaker))fail();
    const first=cursor;
    cursor+=Math.round(seconds*30);
    return {stage,cut,first,end:cursor,seconds:(cursor-first)/30,speaker,caption,focus,cast:actors,props:items,motion,
      light,lightTo,lightAt,cameraSide,cameraPush,ensemble};
  });
  if(cursor>30*150)throw Error('Filme excede o limite do ateliê');
  return {title:value.title,shots,profiles,frames:cursor};
}
export const smooth=(t,a=0,b=1)=>{
  const x=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return x*x*(3-2*x);
};
export function beat(t,act){
  const attack=act==='startle'?.35:.56;
  return {
    anticipate:smooth(t ,0.05 ,0.26)*(1-smooth(t ,0.27,attack)),
    action:smooth(t ,0.25,attack)*(1-smooth(t ,0.78,1)),
    recoil:smooth(t ,0.48 ,0.62)*(1-smooth(t ,0.72 ,0.96)),
    grip:smooth(t ,0.26 ,0.58)*(1-smooth(t ,0.92,1.03)),
  };
}
export function locate(track,u){
  const progress=smooth(u);
  return track.at.map((n,i)=>n+((track.to?.[i]??n)-n)*progress);
}
export function armIK(shoulder,target,lenA,lenB,bend){
  const dx=target[0]-shoulder[0],dy=target[1]-shoulder[1];
  const actual=Math.hypot(dx,dy);
  const d=Math.max(Math.abs(lenA-lenB)+.001,Math.min(lenA+lenB-.001,actual));
  const nx=actual>1e-4?dx/actual:0,ny=actual>1e-4?dy/actual:-1;
  const a=(lenA*lenA-lenB*lenB+d*d)/(2*d);
  const h=Math.sqrt(Math.max(0,lenA*lenA-a*a))*bend;
  return {elbow:[shoulder[0]+nx*a-ny*h,shoulder[1]+ny*a+nx*h],end:[shoulder[0]+nx*d,shoulder[1]+ny*d],miss:Math.max(0,actual-d)};
}
