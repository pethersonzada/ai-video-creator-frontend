// Data-only direction: deterministic by world, stage and absolute frame time.
export const EXTERIORS=Object.freeze({forest:'forest-path',desert:'desert-ruins',space:'lunar-ridge',lab:'lab-workbench',ocean:'reef-dock'});
const looks={
 city:{sky:0x292038,key:0xffd7b0,rim:0x81b9ee,fill:0x95b7df,ground:0x382b42,accent:0xffad69,exposure:1.12,keyPower:2.65,rimPower:2.0,ambient:1.38,fogNear:6.0,fogFar:32},
 forest:{sky:0x264d4b,key:0xffdda0,rim:0x7fd8cf,fill:0xb5d2db,ground:0x5b4939,accent:0xffba74,exposure:1.17,keyPower:2.65,rimPower:2.05,ambient:1.56,fogNear:5.8,fogFar:26},
 desert:{sky:0x846068,key:0xffd49b,rim:0xffab71,fill:0xafa5de,ground:0x694751,accent:0xffd9a1,exposure:1.08,keyPower:3.0,rimPower:1.55,ambient:1.4,fogNear:9,fogFar:39},
 space:{sky:0x12152f,key:0xe3e6ff,rim:0xb698ff,fill:0x91b3e2,ground:0x24253e,accent:0x73e2ff,exposure:1.15,keyPower:2.9,rimPower:2.1,ambient:1.15,fogNear:12,fogFar:46},
 lab:{sky:0x20344a,key:0xe1f3ff,rim:0x54d9d4,fill:0xa7baf4,ground:0x343449,accent:0x80f5e3,exposure:1.10,keyPower:2.5,rimPower:1.9,ambient:1.45,fogNear:7,fogFar:32},
 ocean:{sky:0x0c3547,key:0xa4eaff,rim:0x66dcc9,fill:0x8cbed8,ground:0x123a49,accent:0xffc181,exposure:1.15,keyPower:2.55,rimPower:1.9,ambient:1.6,fogNear:5,fogFar:25},
};
export function cinemaProfile(world,stage){
 const p=looks[world]??looks.city;
 if(stage==='room')return {...p,sky:world==='city'?0x31283e:p.sky,key:0xffd9b7,accent:0xffad69,fogNear:6,fogFar:28};
 if(stage==='hall')return {...p,sky:world==='city'?0x262c3c:p.sky,key:0xb9ddff,fogNear:6,fogFar:28};
 if(stage==='chamber'||stage==='archive')return {...p,key:0xffd5b8,accent:0xffb96d};
 return p;
}
function seed(text){let n=2166136261;for(const char of text)n=Math.imul(n^char.codePointAt(0),16777619);return n>>>0;}
const skins=['#c68d6b','#9e624c','#e6b59a','#794739','#b88162'];
const hairs=['#302337','#4c2e29','#28232b','#573a38','#1e2535'];
const styles=['short','crest','bob','bun','curly'];
const outfits={city:['#465f79','#6d4e70','#315d58'],forest:['#56765b','#a67844','#465766'],desert:['#a36e50','#8d665b','#b58a56'],space:['#566da0','#bb7948','#467b8a'],lab:['#527d90','#e0d0be','#66658a'],ocean:['#da9650','#327b87','#5c6794']};
export function characterFor(world,title){
 const n=seed(world+':'+title), clothes=outfits[world]??outfits.city;
 return {name:'Protagonista',skin:skins[n%skins.length],hair:hairs[(n>>>4)%hairs.length],hairStyle:styles[(n>>>8)%styles.length],suit:clothes[(n>>>12)%clothes.length]};
}
export function faceAt(mood,time,offset=0){
 const t=Math.max(0,time)+offset, phase=((t%4.1)+4.1)%4.1;
 const blink=Math.exp(-(((phase-3.83)/.075)**2));
 const expression={calm:[1,.019,.060],focus:[.83,.014,.052],worry:[1.05,.020,.057],fear:[1.28,.039,.066],surprise:[1.37,.049,.062],relief:[.86,.025,.080]}[mood]??[1,.019,.06];
 const breath=Math.sin(t*2.05)*.003;
 return {eye:expression[0]*(1-.91*blink),mouthY:expression[1]+breath,mouthX:expression[2],gazeX:Math.sin(t*1.27)*.004,gazeY:Math.sin(t*.83)*.003,headTilt:Math.sin(t*1.1)*.012};
}
