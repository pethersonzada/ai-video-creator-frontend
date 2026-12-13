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

function phoneShape(symbol) {
  if(/^[pbm]$/u.test(symbol))return {open:0,width:.80,seal:1,round:0,teeth:0};
  if(/^[fv]$/u.test(symbol))return {open:.16,width:.83,seal:0,round:0,teeth:.93};
  if(/^[uʊoɔwɥ]$/u.test(symbol))return {open:/[oɔ]/u.test(symbol)?.63:.39,width:.68,seal:0,round:.95,teeth:0};
  if(/^[aɑɐæɛɔʌ]$/u.test(symbol))return {open:.91,width:1.02,seal:0,round:0,teeth:.13};
  if(/^[eiɪjẽ]$/u.test(symbol))return {open:.44,width:1.13,seal:0,round:0,teeth:.30};
  if(/^[ʒʃʧʤ]$/u.test(symbol))return {open:.32,width:.77,seal:0,round:.36,teeth:.48};
  if(/^[\p{L}]$/u.test(symbol))return {open:.30,width:.92,seal:0,round:.04,teeth:.36};
  return {open:0,width:.85,seal:0,round:0,teeth:0};
}

export function timedMouthAt({timing,acoustic},seconds) {
  // Token durations are the decoder's 25 ms frames. Stress markings and punctuation
  // are tokens too, so they retain time, but never invent a spoken vowel.
  let first=0,last=timing.length;
  while(first<last){
    const at=(first+last)>>1;
    if(timing[at].end<=seconds)first=at+1;
    else last=at;
  }
  const token=timing[first];
  if(!token||seconds<token.start)return null;
  const shape=phoneShape(token.symbol);
  if(shape.seal)return shape;
  const physical=mouthAt(acoustic,seconds);
  if(!physical)return null;
  const previous=timing[first-1];
  const incoming=previous&&Math.abs(previous.end-token.start)<.001?phoneShape(previous.symbol):shape;
  const next=timing[first+1];
  const outgoing=next&&Math.abs(next.start-token.end)<.001?phoneShape(next.symbol):shape;
  const entry=Math.max(0,1-(seconds-token.start)/.025)*.50;
  const exit=Math.max(0,1-(token.end-seconds)/.020)*.50;
  const envelope=Math.min(1,physical.open*2.4+.18);
  return {
    open:(shape.open*(1-entry-exit)+incoming.open*entry+outgoing.open*exit)*envelope,
    width:shape.width, seal:Math.max(incoming.seal*entry,outgoing.seal*exit),
    round:shape.round, teeth:shape.teeth*envelope,
  };
}
