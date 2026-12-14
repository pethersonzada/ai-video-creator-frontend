import {compilePlan} from './plan.js';

// The requested duration is a minimum, never achieved by speeding up narration.
export function timeDevicePlan(plan, speechSeconds, requested) {
  if (!Number.isInteger(requested)||requested<15||requested>90||speechSeconds.length!==plan.shots.length)
    throw Error('Duração inválida.');
  const frames=plan.shots.map((s,i)=>{
    const d=speechSeconds[i];
    if(!Number.isFinite(d)||d<0)throw Error('Áudio inválido.');
    const count=Math.max(20,Math.ceil((s.caption?d+.34:s.seconds)*30));
    if(count>420)throw Error('Fala longa demais para um plano. Divida o storyboard.');
    return count;
  });
  let remaining=Math.max(0,requested*30-frames.reduce((a,b)=>a+b,0));
  while(remaining>0){
    let moved=false;
    for(let i=0;i<frames.length&&remaining;i++){
      if(frames[i]<420){frames[i]++;remaining--;moved=true;}
    }
    if(!moved)throw Error('Storyboard curto demais para a duração escolhida.');
  }
  const timed={...plan,shots:plan.shots.map((s,i)=>({...s,seconds:frames[i]/30}))};
  const compiled=compilePlan(timed);
  if(compiled.frames>2700)throw Error('A voz ultrapassou 90 segundos. Reduza o roteiro.');
  return timed;
}
