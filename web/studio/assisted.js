import { validateBoard, worldFor, ACTIONS } from './story.js';
import { EXTERIORS, characterFor } from './cinema-director.js';

// Explicit action vocabulary. No generative inference: unrecognized cues are marked
// as reaction shots. Every authored cue has a reusable deterministic motion track.
export const INTERACTIONS = ['ring','answer','listen','door','walk','run','react','meet','greet','endcall','wave','point'];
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
  const tag=text.match(/^\[(ring|answer|listen|door|walk|run|react|meet|greet|endcall|wave|point)\]\s*/i);
  if(tag)return tag[1].toLowerCase();
  return cueTypes.find(([,re])=>re.test(text))?.[0] ?? 'react';
}
const strip = text => text.replace(/^\[(ring|answer|listen|door|walk|run|react|meet|greet|endcall|wave|point)\]\s*/i,'').trim();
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
  if(type==='ring'&&phoneHeld){
    props.push(prop('phone',fixed(handPhone),0,{display:displayFor(text)}));
    cast[0].pose='listen';cast[0].mood='surprise';
    cast[0].right={position:fixed(handPhone),shape:'grip',object:'phone'};
    cast[0].head=path([0,0,0],[.18,.08,.08]);
    camera={position:path([1.25,2.12,2.6],[1.05,2.04,2.25]),target:fixed([.22,1.86,.15]),lens:34};
    events=[sound(.12,'ring'),sound(.52,'ring')];
  }else if(type==='ring'){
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
    cast=[performer([[0,[.24,0,-.49]],[.18,[.24,0,-1.04]],[.34,[-.06,0,-.46]],[.5,[-.66,0,-.04]],[.62,[-1.08,0,-.07]],[.79,[.02,0,-1.12]],[1,[.05,0,-2.35]]],'walk','focus',Math.PI)];
    const handle=t=>[-.66+1.19*Math.cos(t*Math.PI*.54)+.13*Math.sin(-t*Math.PI*.54),1.30,-1.65+1.19*Math.sin(t*Math.PI*.54)+.13*Math.cos(t*Math.PI*.54)];
    cast[0].poses=[[0,'reach'],[.62,'walk']];
    cast[0].left={position:[[0,[.5,1.34,-1.05]],[.18,handle(0)],[.34,handle(.34)],[.5,handle(.72)],[.62,handle(1)],[.82,[.25,1.35,-1.65]],[1,[.25,1.34,-2.2]]],shape:'grip',object:'roomdoor',contact:[.18,.62]};
    gate=[[0,0],[.18,0],[.34,.34],[.5,.72],[.62,1],[1,1]];
    camera={
      position:[[0,[2.10,2.76,2.45]],[.34,[1.77,2.72,1.72]],[.62,[.85,2.70,1.33]],[1,[.84,2.51,1.19]]],
      target:[[0,[.26,1.46,-1.02]],[.18,[.31,1.46,-1.27]],[.49,[-.46,1.40,-.32]],[.62,[-.79,1.40,-.24]],[1,[.02,1.41,-2.12]]],
      lens:39,
    };
    events=[sound(.18,'latch'),sound(.36,'gate'),sound(.78,'steps')];
  }else if(type==='walk'||type==='run'){
    stage='hall';props=[];gate=undefined;
    cast=[performer(path([0,0,1.4],[0,0,type==='run'?-4:-2]),type,'fear',Math.PI)];
    camera={position:path([2.6,2.08,-.9],[2.4,1.97,type==='run'?-6.3:-4.3]),target:path([0,1.35,1.2],[0,1.35,type==='run'?-4:-2]),lens:type==='run'?39:42};
    events=[sound(.12,'steps'),sound(.40,'steps'),sound(.69,'steps')];
  }else if(type==='meet'||type==='greet'){
    stage='hall';props=[];gate=undefined;
    const greeting=type==='greet';
    const a=performer(greeting?path([-.52,0,-3.31],[-.32,0,-3.63]):path([0,0,-2.4],[-.58,0,-3.3]),greeting?'reach':'walk','relief',.85);
    const b={...performer(greeting?path([.59,0,-4],[.30,0,-3.92]):fixed([.65,0,-4]),'stand','worry',-.82),id:'brother'};
    if(greeting){
      const hands=[[0,[.01,1.35,-3.58]],[.45,[0,1.45,-3.78]],[1,[0,1.45,-3.78]]];
      const contact = offset => hands.map(([at,[x,y,z]]) => [at,[x+offset,y,z]]);
      a.right={position:contact(-.036),shape:'grip'};
      b.left={position:contact(.036),shape:'grip'};b.mood='relief';
    }
    cast=[a,b];
    camera={position:path([1.95,2.3,-.25],[1.55,2.15,-.8]),target:fixed([0,1.45,-3.55]),lens:greeting?38:44,...(greeting&&{framing:'medium'})};
    events=greeting?[sound(.45,'breath')]:[sound(.2,'steps')];
  }else if(type==='wave'||type==='point'){
    cast[0].gesture=type;
    cast[0].mood=type==='wave'?'relief':'focus';
    cast[0].head=path([0,.08,0],[-.07,.3,.045]);
    camera={position:path([1.06,2.07,2.9],[.70,1.99,2.57]),target:fixed([.13,1.67,0]),lens:39};
  }else if(type==='endcall'){
    stage='room';cast=[];gate=fixed(1);
    props=[table(),prop('roomdoor',fixed([0,0,-1.65])),prop('phone',fixed(idlePhone),0,{tilt:flat,display:'off'})];
    camera={position:path([1.2,2.1,1.72],[.98,1.87,1.44]),target:fixed(idlePhone),lens:32};
    events=[sound(.2,'click')];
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
export function assisted(title,text,{duration,world='city',cinema=false}={}){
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
        if(type==='ring'||type==='answer'||type==='door'||type==='endcall')stage='room';
        const result=beat(type,strip(line),'beat-'+String.fromCharCode(97+index++),stage,phoneHeld,doorOpen);
        const exterior=cinema&&EXTERIORS[world];
        if(exterior && (result.stage==='hall' || (['react','wave','point'].includes(type)&&!phoneHeld))){
          result.stage=exterior;
          result.props=[]; delete result.gate;
          if(type==='react')result.camera={position:path([2.2,2.15,4.2],[1.55,2.03,3.6]),target:fixed([0,1.5,0]),lens:43};
        }
        if(type==='answer'||type==='listen')phoneHeld=true;
        if(type==='door'){phoneHeld=false;doorOpen=true;}
        if(['walk','run','meet','greet'].includes(type)){stage='hall';phoneHeld=false;}
        return result;
      })};
    return result;
  });
  return {board:validateBoard({title,world,kind:'fiction',...(duration?{duration}:{}),
    character:cinema?characterFor(world,title):{name:'Caio',skin:'#b88062',hair:'#302a32',suit:'#44596e',hairStyle:'short'},scenes}),known,total:raw.length};
}
export const PHONE_TITLE='Dez minutos sem resposta';
export const PHONE_SCRIPT=
'[ring] Às onze e cinquenta, o celular de Caio tocou. Na tela, seu próprio número.\n'+
'[answer] Ele atendeu. A voz do outro lado era a dele, dez minutos no futuro.\n'+
'[listen] Não atenda a próxima ligação. Você vai prometer que liga amanhã.\n'+
'[listen] E ela vai acreditar, como acreditou todas as outras vezes. Então a voz ficou muda.\n'+
'[ring] A irmã ligou. Caio olhou o nome na tela. Fazia seis anos que adiava aquele encontro.\n'+
'[door] Desta vez, deixou o telefone na mesa. Abriu a porta antes que a coragem acabasse.\n'+
'[run] Correu pelo corredor, sem saber se ainda encontraria a irmã. Faltava um minuto.\n'+
'[meet] Ela estava no fim do corredor. Ao vê-lo, parou. Caio finalmente entendeu o aviso.\n'+
'[greet] Ninguém corria perigo. O futuro do qual aquela voz ligara era uma vida inteira de desculpas.\n'+
'[greet] Ao meio-dia, ela estendeu a mão. Caio não disse amanhã. Disse que estava ali.\n'+
'[endcall] Na mesa, a tela apagou. A chamada de dez minutos no futuro nunca mais aconteceu.';
export const phonePilot=()=>assisted(PHONE_TITLE,PHONE_SCRIPT,{duration:75,world:'city'}).board;
