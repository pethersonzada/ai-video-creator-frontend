import { validateBoard, worldFor, ACTIONS } from './story.js';

// Explicit action vocabulary. No generative inference: unrecognized cues are marked
// as reaction shots. Every authored cue has a reusable deterministic motion track.
export const INTERACTIONS = ['ring','answer','listen','door','walk','run','react'];
const fixed = v => [[0,v]];
const path = (a,b) => [[0,a],[1,b]];
const cueTypes = [
  ['answer', /\b(atende|atendeu|pegou|pega|ergueu|levou ao ouvido|atender|atendi)\b/i],
  ['ring', /tocou|toca\b|vibrou|vibra|ligação|telefone toca/i],
  ['listen', /escut|ouvi|voz|sussurr|disse ao telefone/i],
  ['door', /maçaneta|abriu a porta|abrir a porta|abre a porta|atravessou a porta/i],
  ['run', /correu|corre\b|perseg|fugiu|disparou|corrida/i],
  ['walk', /caminh|andou|saiu|entrou|voltou|desceu|subiu/i],
];
export function inferAction(text) {
  const tag=text.match(/^\[(ring|answer|listen|door|walk|run|react)\]\s*/i);
  if(tag)return tag[1].toLowerCase();
  return cueTypes.find(([,re])=>re.test(text))?.[0] ?? 'react';
}
const strip = text => text.replace(/^\[(ring|answer|listen|door|walk|run|react)\]\s*/i,'').trim();
const performer=(position,pose='stand',mood='focus',yaw=0)=>({id:'iris',position,pose,mood,yaw:fixed(yaw)});
const prop=(id,position,spin=0,extra={})=>({id,position,spin:fixed(spin),...extra});
const sound=(at,name,position)=>({at,sound:name,...(position?{position,effect:'signal'}:{})});
const table=()=>prop('table',fixed([.75,0,.53]));
const idlePhone=[.49,1.14,.57], handPhone=[.34,1.89,.19];
const flat=fixed([-Math.PI/2,0,0]);
const displayFor=text=>/próprio número|seu próprio/i.test(text)?'self':/irmã/i.test(text)?'sister':'incoming';
function beat(type,text,id,stage='room',phoneHeld=false,doorOpen=false) {
  let cast=[performer(fixed([0,0,0]),'stand','focus')], props=[], events=[];
  let camera={position:path([2.7,2.35,4.4],[2.1,2.2,3.9]),target:fixed([.1,1.44,0]),lens:40};
  let gate;
  if(stage==='room'){
    props=[table(),prop('roomdoor',fixed([0,0,-1.65]))];
    gate=fixed(doorOpen?1:0);
  }
  if(type==='ring'){
    props.push(prop('phone',[[0,idlePhone],[.18,[.49,1.16,.57]],[.33,idlePhone],[.48,[.49,1.16,.57]],[1,idlePhone]],0,{tilt:flat,display:displayFor(text)}));
    cast[0].mood='surprise';cast[0].head=path([0,0,0],[.31,.22,0]);
    camera={position:path([1.7,2.25,2.5],[1.03,1.92,1.76]),target:fixed([.49,1.20,.57]),lens:38};
    events=[sound(.10,'ring',idlePhone),sound(.48,'ring',idlePhone)];
  }else if(type==='answer'){
    const lift=[[0,idlePhone],[.23,idlePhone],[.48,[.4,1.53,.38]],[.78,handPhone],[1,handPhone]];
    props.push(prop('phone',lift,0,{tilt:[[0,[-Math.PI/2,0,0]],[.23,[-Math.PI/2,0,0]],[.75,[0,.12,.12]],[1,[0,.12,.12]]],display:'connected'}));
    cast[0].pose='reach';cast[0].mood='worry';
    cast[0].right={position:[[0,[.48,1.36,.12]],...lift.slice(1)],shape:'grip',object:'phone'};
    cast[0].head=path([.26,.12,0],[-.04,-.1,.12]);
    camera={position:path([2.4,2.2,3.6],[1.7,2.12,2.9]),target:fixed([.18,1.65,.15]),lens:39};
    events=[sound(.28,'click')];
  }else if(type==='listen'||(type==='react'&&phoneHeld)){
    props.push(prop('phone',fixed(handPhone),0,{display:displayFor(text)==='sister'?'sister':'connected'}));
    cast[0].pose='listen';cast[0].mood=type==='listen'?'worry':'fear';
    cast[0].right={position:fixed(handPhone),shape:'grip',object:'phone'};
    cast[0].head=path([0,-.13,.05],[-.08,.12,.1]);
    camera={position:path([1.5,2.15,3.0],[1.2,2.17,2.6]),target:fixed([.1,1.94,.1]),lens:35};
  }else if(type==='door'){
    // Door pivot is at x=-.66; handle follows its swing around this hinge.
    stage='room';
    props=[table(),prop('phone',fixed(idlePhone),0,{tilt:flat,display:'off'}),prop('roomdoor',fixed([0,0,-1.65]))];
    cast=[performer([[0,[.24,0,-.79]],[.56,[.24,0,-.79]],[.72,[.05,0,-1.4]],[1,[.05,0,-2.35]]],'walk','focus',Math.PI)];
    const handle=t=>[-.66+1.19*Math.cos(t*Math.PI*.54)+.13*Math.sin(-t*Math.PI*.54),1.12,-1.65+1.19*Math.sin(t*Math.PI*.54)+.13*Math.cos(t*Math.PI*.54)];
    cast[0].poses=[[0,'reach'],[.62,'walk']];
    cast[0].left={position:[[0,[.5,1.34,-1.05]],[.18,handle(0)],[.34,handle(.34)],[.5,handle(.72)],[.62,handle(1)],[.82,[.25,1.35,-1.65]],[1,[.25,1.34,-2.2]]],shape:'grip',object:'roomdoor'};
    gate=[[0,0],[.18,0],[.34,.34],[.5,.72],[.62,1],[1,1]];
    camera={position:path([2.4,2.6,3.0],[2.3,2.35,2.1]),target:path([.05,1.35,-.8],[0,1.35,-1.75]),lens:39};
    events=[sound(.18,'latch'),sound(.36,'gate'),sound(.78,'steps')];
  }else if(type==='walk'||type==='run'){
    stage='hall';props=[];gate=undefined;
    cast=[performer(path([0,0,1.4],[0,0,type==='run'?-4:-2]),type,'fear',Math.PI)];
    camera={position:path([2.6,2.08,-.9],[2.4,1.97,type==='run'?-6.3:-4.3]),target:path([0,1.35,1.2],[0,1.35,type==='run'?-4:-2]),lens:type==='run'?39:42};
    events=[sound(.12,'steps'),sound(.40,'steps'),sound(.69,'steps')];
  }else{
    if(stage==='room')props.push(prop('phone',fixed(idlePhone),0,{tilt:flat,display:'off'}));
    cast[0].mood='surprise';cast[0].head=path([0,.22,0],[0,-.18,-.06]);
  }
  return {id,action:text.slice(0,180),stage,cast,props,camera,events,...(gate&&{gate})};
}
function chunks(text){
  const clean=text.replace(/\r/g,'').trim();
  let lines=clean.split(/\n+/).map(s=>s.trim()).filter(Boolean);
  if(lines.length<2)lines=clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map(s=>s.trim())??[];
  return lines;
}
export function assisted(title,text,{duration,world='city'}={}){
  if(typeof text!=='string'||text.length>4500)throw Error('Use até 4.500 caracteres.');
  const raw=chunks(text);
  if(raw.length<2||raw.length>25)throw Error('Use 2 a 25 falas, uma por linha ou frase.');
  if(raw.some(x=>!strip(x)||strip(x).length>180))throw Error('Divida falas longas: máximo de 180 caracteres por linha.');
  const types=raw.map(inferAction), known=types.filter(x=>x!=='react').length;
  const lineGroups=[];const groupSize=Math.ceil(raw.length/5);
  for(let i=0;i<raw.length;i+=groupSize)lineGroups.push(raw.slice(i,i+groupSize));
  if(lineGroups.length===1)lineGroups.push([lineGroups[0].pop()]);
  let stage='room',phoneHeld=false,doorOpen=false,index=0;
  const scenes=lineGroups.map((group,i)=>{
    const result={action:ACTIONS[i],label:'Sequência '+(i+1),lines:group.map(strip),
      direction:{set:'street',expression:'focus',effect:'dust',sound:'calm',camera:'track',light:'#ffccaa',props:[]},
      blocking:group.map(line=>{
        const type=inferAction(line);
        if(type==='ring'||type==='answer'||type==='door')stage='room';
        const result=beat(type,strip(line),'beat-'+String.fromCharCode(97+index++),stage,phoneHeld,doorOpen);
        if(type==='answer'||type==='listen')phoneHeld=true;
        if(type==='door'){phoneHeld=false;doorOpen=true;}
        if(type==='walk'||type==='run'){stage='hall';phoneHeld=false;}
        return result;
      })};
    return result;
  });
  return {board:validateBoard({title,world,kind:'fiction',...(duration?{duration}:{}),
    character:{name:'Caio',skin:'#b88062',hair:'#302a32',suit:'#44596e',hairStyle:'short'},scenes}),known,total:raw.length};
}
export const PHONE_TITLE='Dez minutos sem resposta';
export const PHONE_SCRIPT=
'[ring] Às onze e cinquenta, o telefone de Caio tocou. Na tela, seu próprio número.\n'+
'[answer] Ele atendeu. A voz do outro lado tinha o mesmo fôlego curto que a dele.\n'+
'[listen] Não atenda a próxima ligação, disse a voz. Faltam dez minutos.\n'+
'[listen] Caio perguntou o que aconteceria. Só ouviu o ruído de uma porta batendo.\n'+
'[react] O telefone vibrou outra vez. O número agora era o da irmã que não via havia anos.\n'+
'[door] Caio largou o aparelho, abriu a porta e saiu. Precisava vê-la pessoalmente.\n'+
'[run] Correu pelo corredor, mas a luz do elevador marcava onze e cinquenta e nove.\n'+
'[react] Percebeu então: era a voz do futuro que estava tentando impedir o reencontro.\n'+
'[walk] Desceu pelo corredor. Pela primeira vez em anos, escolheu não fugir.\n'+
'[react] Ao meio-dia, não houve acidente. Só o silêncio de um futuro que acabara de mudar.\n'+
'[react] E, no bolso vazio, Caio ouviu o último toque.';
export const phonePilot=()=>assisted(PHONE_TITLE,PHONE_SCRIPT,{duration:75,world:'city'}).board;
