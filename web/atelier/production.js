import {compilePlan,IDENTITIES,PROPS} from './plan.js';

const sets={forest:'woods',ocean:'observatory',space:'orbit',city:'press',lab:'observatory',desert:'woods'};
const stages={'relay-yard':'observatory','relay-control':'press','forest-path':'woods','lunar-ridge':'orbit'};
// Map every supported direction prop to a reviewed, original Atelier asset.
const objects={radio:'lantern',fuse:'key',fusebox:'type',phone:'paper',beacon:'lantern',button:'lens',network:'rays',
  gate:'type',buoy:'earth',hatch:'lens',beam:'rays',handhold:'bent-key',roomdoor:'type',table:'paper'};
const looks={bun:'scarf',crest:'crest',short:'cap',curly:'braids',bob:'scarf'};
const appearances=Object.values(IDENTITIES);
const voices=['pf_dora','pm_alex','pm_santa'];
const clamp=n=>Math.min(14,Math.max(.65,n));

export function atelierFromProduction(input,{episodeId}={}){
  // The authenticated job endpoint returns a snapshot containing result.production.
  // A pending or failed job must never be rendered as an example.
  if(input?.status!==undefined){
    if(input.status!=='succeeded'||!input.result)throw Error('Tarefa de direção ainda não concluída.');
    input=input.result;
  }
  if(input?.production!==undefined){
    if(!['episode','scene'].includes(input.operation))throw Error('Resultado não contém direção de cena.');
    input=input.production;
  }
  const episodes=input?.episodes;
  const episode=episodes?.find(item=>item.id===episodeId);
  if(episodes&&!episode)throw Error('Selecione um episódio válido.');
  const board=episode?.storyboard??episode?.board??input?.board??input;
  if(!Array.isArray(board?.scenes)||typeof board.title!=='string')throw Error('Storyboard de produção inválido.');
  const roster=input.cast??board.cast??[];
  const profiles={};
  for(const [i,person] of roster.entries()){
    if(!/^[a-z][a-z0-9-]{0,23}$/.test(person.id)||Object.hasOwn(profiles,person.id))throw Error('Identidade inválida.');
    const base=appearances[i%appearances.length];
    profiles[person.id]={...base,name:person.name??base.name,skin:person.skin??base.skin,
      hair:person.hair??base.hair,coat:person.suit??base.coat,style:looks[person.hairStyle]??base.style,
      voiceId:person.voiceId??voices[i%voices.length]};
  }
  if(!roster.length)profiles.lia={...IDENTITIES.lia,voiceId:'pf_dora'};
  const fallback=Object.keys(profiles)[0];
  const shots=board.scenes.flatMap(scene=>{
    const previous=new Map();
    return (scene.shots??scene.lines.map(line=>({line}))).map(raw=>{
      const aliases=new Map();
      const props=[];
      for(const p of raw.props??[]){
        const id=PROPS.includes(p.id)?p.id:objects[p.id];
        if(!id||props.some(item=>item.id===id))continue;
        aliases.set(p.id,id);
        props.push({id,at:p.at,state:p.to?'slide':raw.light==='blackout'?'dim':'lit'});
      }
      const cast=(raw.actors??[{id:fallback,at:[-.45,0,.15],pose:'listen'}]).map(actor=>{
        const at=actor.at??previous.get(actor.id);
        if(!at)throw Error('Marca inicial ausente.');
        previous.set(actor.id,actor.to??at);
        const touch=aliases.get(actor.right?.prop??actor.left?.prop);
        return {id:actor.id,at,to:actor.to,side:actor.yaw<-.7?-1:1,
          act:touch?'take':actor.to?'walk':actor.gesture==='flinch'?'startle':
            raw.speaker===actor.id?'speak':actor.gesture==='point'?'point':'listen',
          target:touch??aliases.get(actor.look)??(Object.hasOwn(profiles,actor.look)?actor.look:undefined)};
      });
      const ids=[...cast.map(a=>a.id),...props.map(p=>p.id)];
      const focus=aliases.get(raw.camera?.subject)??raw.camera?.subject;
      const speaker=raw.voice!=='radio'&&cast.some(a=>a.id===raw.speaker)?raw.speaker:'narrator';
      return {stage:stages[scene.stage]??sets[scene.stage]??sets[board.world]??'observatory',
        cut:raw.camera?.format==='detail'&&!aliases.has(raw.camera.subject)?'medium':raw.camera?.format??'medium',
        focus:ids.includes(focus)?focus:ids[0],cast,props,speaker,caption:raw.line??'',
        spoken:raw.voiceDirection?.spoken,pace:raw.voiceDirection?.pace,
        voiceId:raw.speaker&&profiles[raw.speaker]?.voiceId||board.narratorVoice||'pm_santa',
        seconds:clamp(raw.silence??((raw.line?.length??0)/14+.65)),
        motion:raw.camera?.push?'dolly':'locked',
        light:raw.light,lightTo:raw.lightTo,lightAt:raw.lightAt,
        cameraSide:raw.camera?.side,cameraPush:raw.camera?.push,
        ensemble:raw.camera?.ensemble};
    });
  });
  const plan={version:'atelier-1',title:board.title.slice(0,75),profiles,shots};
  compilePlan(plan);
  return plan;
}
