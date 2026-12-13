// Pure manifest operations; server validates again and protects approved revisions.
export const CATEGORIES=[['science','Ciência'],['curiosities','Curiosidades'],['history','História'],['technology','Tecnologia'],['suspense','Suspense'],['horror','Terror'],['scifi','Ficção científica'],['mystery','Mistério'],['comedy','Comédia'],['education','Educação'],['fantasy','Fantasia']];
export const factual=category=>['science','curiosities','history','technology','education'].includes(category);
export function makeManifest(outline,category,duration,seed){
  if(!outline?.episodes?.length||outline.episodes.length>8)throw Error('Plano de série inválido.');
  return {version:1,category,duration,seed,outline:structuredClone(outline),
    episodes:outline.episodes.map((plan,i)=>({id:'episode-'+(i+1),plan:structuredClone(plan),approved:false})),factual_review:false};
}
export function editEpisode(manifest,index,patch){
  const copy=structuredClone(manifest),episode=copy.episodes[index];
  if(!episode||episode.approved)throw Error('Episódio aprovado ou inexistente.');
  if(patch.script!==undefined){
    if(typeof patch.script!=='string'||patch.script.trim().length<3||patch.script.length>3500)throw Error('Roteiro inválido.');
    episode.plan.script=patch.script.trim();copy.outline.episodes[index]=structuredClone(episode.plan);delete episode.board;episode.evidence=[];episode.reviewed=false;
  }
  if(patch.board!==undefined){episode.board=structuredClone(patch.board);episode.reviewed=false;}
  if(patch.evidence!==undefined){episode.evidence=structuredClone(patch.evidence);episode.reviewed=false;}
  if(patch.reviewed!==undefined)episode.reviewed=patch.reviewed===true;
  if(patch.approved){
    if(!episode.board)throw Error('Gere o storyboard primeiro.');
    if(factual(copy.category)&&(!episode.reviewed||!episode.evidence?.length))throw Error('Revise as informações factuais primeiro.');
    episode.approved=true;
  }
  return copy;
}
export function reorder(manifest,index,delta){
  const copy=structuredClone(manifest),to=index+delta;
  if(copy.episodes.some(e=>e.approved))throw Error('Ordem bloqueada após aprovação.');
  if(to<0||to>=copy.episodes.length)return copy;
  [copy.episodes[index],copy.episodes[to]]=[copy.episodes[to],copy.episodes[index]];
  copy.outline.episodes=copy.episodes.map(e=>structuredClone(e.plan));
  return copy;
}
const take=(obj,keys)=>Object.fromEntries(keys.filter(k=>obj?.[k]!==undefined).map(k=>[k,obj[k]]));
// Strip derived blocking and browser-only data; backend accepts only data-only V2 source.
export function sourceBoard(board){
  if(board?.version!==2)throw Error('Use um storyboard Cinema V2.');
  return {...take(board,['version','kind','title','world','genre','duration','timing','narratorVoice']),
    cast:board.cast.map(p=>take(p,['id','name','profile','suit','skin','hair','hairStyle','voiceId'])),
    scenes:board.scenes.map(s=>({label:s.label,stage:s.stage,shots:s.shots.map(shot=>({
      ...take(shot,['intent','line','silence','light','lightTo','lightAt','speaker','voice','voiceDirection','sounds','gate']),
      actors:shot.actors.map(p=>({...take(p,['id','pose','mood','at','to','yaw','look','gesture','left','right'])})),
      props:shot.props.map(p=>take(p,['id','at','to','display'])),
      camera:take(shot.camera,['format','subject','side','push','ensemble']),
    }))}))};
}
