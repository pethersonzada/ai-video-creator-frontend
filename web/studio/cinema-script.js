import {BR_VOICES, validateVoiceDirection} from './voice-plan.js';
import { STAGES, PROPS, POSES, MOODS, SOUNDS, validateBlocking } from './blocking.js';
import { validateCharacter } from './direction.js';

const LABELS = ['arrive','search','reach','reveal','leave'];
const FILM_WORLDS = ['ocean','space','forest','desert','city','lab'];
const FILM_LOOKS = ['suspense','adventure','drama'];
const LIGHTS = ['work','emergency','blackout','signal'];
const FORMATS = {
  wide: { height:1.05, lift:1.55, distance:6.5, lens:43 },
  medium: { height:1.52, lift:.72, distance:3.7, lens:39 },
  close: { height:2.02, lift:.14, distance:1.48, lens:39 },
  detail: { height:0, lift:.37, distance:1.16, lens:35 },
};
const PROFILES = ['operator','keeper','courier'];
const safeId = id => typeof id === 'string' && /^[a-z][a-z0-9-]{1,23}$/.test(id);
const text = (value,max) => typeof value === 'string' && value.trim() && value.length<=max && !/[\r\n]/.test(value);
const xyz = v => Array.isArray(v) && v.length===3 && v.every(n=>Number.isFinite(n)&&Math.abs(n)<=18);
const unit = v => Number.isFinite(v)&&v>=0&&v<=1;
const one = v => [[0,v]];
const path = (a,b) => b === undefined ? one(a) : [[0,a],[1,b]];
const add = (a,b,scale=1) => a.map((n,i)=>n+b[i]*scale);

function insist(condition, where) {
  if (!condition) throw Error('Direção V2 inválida em '+where+'.');
}

function targetFor(id,cast,props) {
  const actor = cast.find(item=>item.id===id);
  if (actor) return { track:actor.position, actor:true };
  const prop = props.find(item=>item.id===id);
  if (prop) return { track:prop.position, actor:false };
}

function cameraFor(camera,cast,props,where) {
  const style = Object.hasOwn(FORMATS,camera?.format) && FORMATS[camera.format];
  const subject = targetFor(camera?.subject,cast,props);
  const side = camera?.side ?? 0;
  const push = camera?.push ?? 0;
  insist(style && subject && Number.isFinite(side) && Math.abs(side)<=1 &&
    Number.isFinite(push) && Math.abs(push)<=.35,where+' / câmera');
  insist(camera.format==='detail' ? !subject.actor : subject.actor,where+' / assunto da câmera');
  const target = subject.track.map(([at,point])=>[at,add(point,[0,style.height,0])]);
  const theta = side * .88;
  const natural = [Math.sin(theta)*style.distance,style.lift,Math.cos(theta)*style.distance];
  const offset = camera.offset ?? natural;
  const magnitude = Math.hypot(...(Array.isArray(offset)?offset:[]));
  insist(xyz(offset) && magnitude >= .55 && magnitude <= 9,where+' / posição da câmera');
  const position = target.map(([at,point])=>[at,add(point,offset,1-at*push)]);
  if (position.length===1 && push!==0) position.push([1,add(target[0][1],offset,1-push)]);
  return { position,target,lens:style.lens,format:camera.format,subject:camera.subject,
    ensemble:camera.ensemble===true && ['wide','medium'].includes(camera.format), framing:camera.format==='medium'?'medium':'full' };
}

// Rebuild all executable inputs from whitelisted, bounded data. Serialized
// compiled tracks are ignored on import; only the source shots are authoritative.
export function compileDirection(value) {
  insist(value?.version===2 && value.kind==='fiction' && FILM_LOOKS.includes(value.genre),'versão ou gênero');
  const world=value.world??'city';
  insist(FILM_WORLDS.includes(world),'mundo');
  insist(text(value.title,90) && value.title.trim().length>=3 && Number.isInteger(value.duration) &&
    value.duration>=15 && value.duration<=90,'título ou duração');
  insist(Array.isArray(value.cast) && value.cast.length>=1 && value.cast.length<=4,'elenco');
  insist(value.narratorVoice===undefined||BR_VOICES.includes(value.narratorVoice),'voz do narrador');
  insist(value.timing===undefined||value.timing==='audio','duração pela voz');
  const roster = value.cast.map(person=>{
    insist(person && safeId(person.id) && !PROPS.includes(person.id) && person.id!=='narrator' &&
      PROFILES.includes(person.profile) && (person.voiceId===undefined||BR_VOICES.includes(person.voiceId)),'identidade, figurino ou voz');
    return { id:person.id,profile:person.profile,...validateCharacter(person),voiceId:person.voiceId };
  });
  const identities = new Set(roster.map(person=>person.id));
  insist(identities.size===roster.length,'identidades repetidas');
  insist(Array.isArray(value.scenes) && value.scenes.length>=2 && value.scenes.length<=5,'cenas');
  const scenes = value.scenes.map((scene,index)=>{
    const {label,stage,shots} = scene??{};
    const chapter = `cena ${index+1}`;
    insist(text(label,45) && STAGES.includes(stage) && Array.isArray(shots) && shots.length>=1 && shots.length<=5,chapter);
    let previous = new Map();
    const cleanShots = [], blocking = [];
    for (const [number,shot] of shots.entries()) {
      const where = `${chapter}, plano ${number+1}`;
      const quiet=shot?.line===''&&Number.isFinite(shot.silence)&&shot.silence>=.35&&shot.silence<=4;
      insist(shot && text(shot.intent,145) && (quiet||shot.silence===undefined&&text(shot.line,175)&&shot.line.split(/\s+/).every(w=>w.length<=34)) &&
        LIGHTS.includes(shot.light) && (shot.lightTo===undefined&&shot.lightAt===undefined||LIGHTS.includes(shot.lightTo)&&unit(shot.lightAt)&&shot.lightAt>0&&shot.lightAt<.92) && Array.isArray(shot.actors) && shot.actors.length<=roster.length,where);
      const rawProps = shot.props ?? [];
      insist(Array.isArray(rawProps) && rawProps.length<=8 && new Set(rawProps.map(p=>p?.id)).size===rawProps.length,where+' / objetos');
      const props = rawProps.map(p=>{
        insist(p && PROPS.includes(p.id) && xyz(p.at) && (p.to===undefined || xyz(p.to)) &&
          (p.spin===undefined||Array.isArray(p.spin)&&p.spin.length===2&&p.spin.every(n=>Number.isFinite(n)&&Math.abs(n)<=Math.PI)),
          where+' / objeto');
        return {...(p.id==='phone'&&p.display!==undefined&&{display:p.display}), id:p.id,position:path(p.at,p.to),
          ...(p.spin&&{spin:path(...p.spin)})};
      });
      const cast = shot.actors.map(p=>{
        insist(p && identities.has(p.id) && POSES.includes(p.pose) && MOODS.includes(p.mood) &&
          (p.at === undefined || xyz(p.at)) && (p.to === undefined || xyz(p.to)) &&
          (p.yaw === undefined || Number.isFinite(p.yaw)&&Math.abs(p.yaw)<=Math.PI),where+' / atuação');
        const prior = previous.get(p.id);
        const origin = p.at ?? prior?.position.at(-1)[1];
        insist(origin,where+' / posição inicial do ator');
        const motion = p.to && Math.hypot(...p.to.map((n,i)=>n-origin[i]))>=.12;
        const position = path(origin,p.to);
        const yaw = p.yaw ?? (motion ? Math.atan2(p.to[0]-origin[0],p.to[2]-origin[2]) : prior?.yaw[0][1] ?? 0);
        const result = {id:p.id,pose:p.pose,mood:p.mood,previousMood:prior?.mood??p.mood,position,yaw:one(yaw)};
        if (p.look!==undefined) result.look=p.look;
        if (p.gesture!==undefined) result.gesture=p.gesture;
        return result;
      });
      insist(new Set(cast.map(p=>p.id)).size===cast.length,where+' / elenco duplicado');
      const speaker = shot.speaker ?? 'narrator';
      const voice = shot.voice ?? 'direct';
      insist(voice==='direct'||voice==='radio'&&speaker!=='narrator'&&props.some(p=>p.id==='radio'),where+' / fonte da voz');
      insist(!quiet||speaker==='narrator'&&voice==='direct',where+' / silêncio');
      insist(speaker==='narrator'||cast.some(p=>p.id===speaker)||voice==='radio'&&identities.has(speaker),where+' / locutor presente');
      for (const actor of cast) {
        const raw = shot.actors.find(p=>p.id===actor.id);
        insist(actor.look===undefined || actor.look!==actor.id&&targetFor(actor.look,cast,props),where+' / direção do olhar');
        for (const hand of ['left','right']) {
          const grip = raw[hand];
          if (grip===undefined) continue;
          const object = props.find(p=>p.id===grip?.prop);
          const during = grip?.during??[.20,.77];
          insist(object && Array.isArray(during) && during.length===2&&during.every(unit)&&during[0]<during[1] &&
            ['grip','finger','fist'].includes(grip.shape),where+' / contato');
          actor[hand] = {object:object.id,position:object.position,shape:grip.shape,hold:during};
        }
      }
      const events = shot.sounds??[];
      insist(Array.isArray(events) && events.length<=8 && events.every(e=>e && unit(e.at) && Object.hasOwn(SOUNDS,e.sound)),where+' / som');
      const gate = shot.gate;
      insist(gate===undefined || Array.isArray(gate) && gate.length===2&&gate.every(unit),where+' / porta');
      const beat = {id:'direction-'+String.fromCharCode(97+index,97+number),action:shot.intent,stage,cast,props,speaker,voice,
        light:shot.light,lightTo:shot.lightTo,lightAt:shot.lightAt,camera:cameraFor(shot.camera,cast,props,where),events:events.map(({at,sound})=>({at,sound})),
        ...(gate&&{gate:path(...gate)})};
      blocking.push(beat);
      previous = new Map(cast.map(actor=>[actor.id,actor]));
      // All fields below are the primitive source values already checked above.
      const actors = shot.actors.map(p=>{
        const {id,pose,mood,at,to,yaw,look,gesture}=p;
        const contact = hand=>hand&&({prop:hand.prop,shape:hand.shape,...(hand.during&&{during:hand.during})});
        return {id,pose,mood,at,to,yaw,look,gesture,left:contact(p.left),right:contact(p.right)};
      });
      const {format,subject,side,push,offset,ensemble}=shot.camera;
      cleanShots.push({intent:shot.intent,line:shot.line.trim(),silence:shot.silence,voiceDirection:validateVoiceDirection(shot.voiceDirection),light:shot.light,lightTo:shot.lightTo,lightAt:shot.lightAt,speaker,voice,actors,
        camera:{format,subject,side,push,offset,ensemble:ensemble===true},
        props:rawProps.map(({id,at,to,display,spin})=>({id,at,to,spin,display:id==='phone'?display:undefined})),
        sounds:beat.events,gate});
    }
    validateBlocking(blocking,cleanShots.length,index+1,{identities});
    return {label:label.trim(),stage,action:LABELS[index],shots:cleanShots,
      lines:cleanShots.map(s=>s.line),blocking,direction:{sound:stage==='relay-yard'?'calm':'metal'}};
  });
  return {version:2,kind:'fiction',world,genre:value.genre,title:value.title.trim(),duration:value.duration,timing:value.timing,narratorVoice:value.narratorVoice,cast:roster,scenes};
}
