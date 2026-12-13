// Factories expose a canvas and deterministic drawing; encoding owns the canvas.
export async function selectRenderer(mode,{economy,atelier,remote,authorizeRemote}){
  if(mode==='economy')return economy();
  if(mode==='atelier')return atelier();
  if(mode==='remote'&&authorizeRemote===true&&remote)return remote();
  throw Error('Renderer indisponível ou sem autorização.');
}

export async function atelierComposite({canvas,board,width,height,timeline,rendering}){
  const {atelierFromProduction}=await import('./production.js');
  const {createAtelier}=await import('./player.js');
  const plan=atelierFromProduction(board);
  const cues=timeline.flatMap(scene=>scene.cues);
  if(cues.length!==plan.shots.length)throw Error('Planos e faixas de voz incompatíveis.');
  for(const [index,cue] of cues.entries())plan.shots[index].seconds=(cue.end-cue.first)/30;
  canvas.width=width;
  canvas.height=height;
  const context=canvas.getContext('2d');
  const internalWidth=rendering.internalWidth??width;
  const atelier=await createAtelier(plan,{width:internalWidth,height:Math.round(internalWidth*height/width),economy:rendering.economical});
  let last;
  return {
    draw(_action,time,_phase,line,_title,_voicePhase,_blocking,_progress,mouth){
      last=atelier.render(Math.round(time*30),{capture:false,mouth:mouth?.open??0});
      context.drawImage(atelier.canvas,0,0,width,height);
      if(line){
        context.font='600 '+Math.round(width*.034)+'px sans-serif';
        context.textAlign='center';
        const words=line.split(/\s+/);
        const lines=[''];
        for(const word of words){
          const current=lines.at(-1);
          const candidate=current?current+' '+word:word;
          if(current&&context.measureText(candidate).width>width*.82)lines.push(word);
          else lines[lines.length-1]=candidate;
        }
        const step=width*.047;
        for(const [i,text] of lines.entries()){
          const y=height*.88-(lines.length-1-i)*step;
          context.lineWidth=width*.008;
          context.strokeStyle='#202033';
          context.fillStyle='#fff5dc';
          context.strokeText(text,width/2,y);
          context.fillText(text,width/2,y);
        }
      }
    },
    stats:()=>({calls:last?.calls,triangles:last?.triangles,contactError:last?.contact}),
    dispose:atelier.dispose,
  };
}
