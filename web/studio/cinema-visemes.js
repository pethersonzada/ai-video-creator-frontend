// Browser-side analysis of decoded Piper PCM. Piper exposes phoneme IDs in
// phonemization and PCM from ONNX, without per-phone durations. The acoustic
// estimates below drive articulation without assigning phonetic timestamps.
export function analyseSpeech(samples, rate, fps) {
  const count = Math.ceil(samples.length/rate*fps);
  const levels = new Float32Array(count);
  const shapes = new Float32Array(count);
  let peak = 0;
  const step = Math.max(1,Math.round(rate/12000));
  const window = Math.max(step,Math.round(rate*.021));
  for(let frame=0;frame<count;frame++){
    const start=Math.floor(frame*rate/fps);
    const end=Math.min(samples.length,start+window);
    let energy=0, roughness=0,crossings=0,previous=0,n=0;
    for(let i=start;i<end;i+=step){
      const signal=samples[i];
      energy+=signal*signal;
      if(n){roughness+=(signal-previous)**2;crossings+=Number((signal>0)!==(previous>0));}
      previous=signal;n++;
    }
    const level=Math.sqrt(energy/Math.max(1,n));
    peak=Math.max(level,peak);
    levels[frame]=level;
    const ratio=Math.sqrt(roughness/Math.max(energy,1e-9));
    shapes[frame]=Math.max(0,Math.min(1,(ratio+crossings/Math.max(1,n)-.20)*2.65));
  }
  for(let i=0;i<count;i++){
    levels[i]=Math.max(0,Math.min(1,(levels[i]-peak*.052)/Math.max(.018,peak*.64)));
  }
  return {levels,shapes,fps};
}

export function mouthAt(analysis,seconds) {
  if(!analysis || seconds<0 || seconds*analysis.fps>=analysis.levels.length) return null;
  const index=seconds*analysis.fps, left=Math.floor(index), t=index-left;
  const a=analysis.levels[left], b=analysis.levels[left+1]??0;
  const bright=analysis.shapes[left]*(1-t)+(analysis.shapes[left+1]??0)*t;
  const openness=Math.pow(a*(1-t)+b*t,.76);
  return {open:openness*(1-bright*.38),width:.48+bright*.42+openness*.19};
}
