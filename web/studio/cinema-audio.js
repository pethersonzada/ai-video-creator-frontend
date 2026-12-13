import {SOUNDS} from './blocking.js';
import {footfallFractions} from './cinema-acting.js';

const RATE=48000;
const FPS=30;
const TAU=2*Math.PI;
const levels={wind:.30,breath:.085,foot:.095,fuse:.20};
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));

function noise(seed) {
  let state=seed|0;
  return ()=>{
    state^=state<<13;
    state^=state>>>17;
    state^=state<<5;
    return (state>>>0)/2147483648-1;
  };
}

function atmosphere(left,right,scene,seed) {
  const from=scene.first*RATE/FPS;
  const span=(scene.end-scene.first)*RATE/FPS;
  const exterior=scene.stage==='relay-yard';
  const stop=scene.cues.find(c=>c.blocking?.lightTo==='blackout');
  const black=stop?(stop.first-scene.first+(stop.end-stop.first)*stop.blocking.lightAt)*RATE/FPS:Infinity;
  const n=noise(seed);
  let low=0,rumble=0;
  const scale=scene.blocking?.[0]?.light==='blackout' ? .2 : 1;
  for(let i=0;i<span;i++){
    const t=i/RATE;
    const white=n();
    low+=(exterior?.038:.012)*(white-low);
    rumble+=.0018*(low-rumble);
    const edge=Math.min(1,t*5,(span-i)/RATE*4);
    const power=(i>black ? .18+.82*Math.exp(-(i-black)*10/RATE):1)*scale;
    const breeze=.57+.34*Math.sin(t*.76)+.10*Math.sin(t*2.29);
    const bed=exterior ? .033*low*breeze+.105*rumble : (.014*low+.010*Math.sin(TAU*t*60)+.003*Math.sin(TAU*t*120))*power;
    const drift=.002*Math.sin(TAU*t*(exterior?1.17:.62))*power;
    const separated=.009*low*Math.sin(t*.82);
    left[from+i]+=edge*(bed+drift+separated);
    right[from+i]+=edge*(bed+drift-separated);
  }
}

function underscore(left,right,timeline,genre) {
  const length=left.length;
  const first=timeline[0].cues[0].end*RATE/FPS;
  const last=timeline.at(-1).cues.at(-1).first*RATE/FPS;
  const silence=timeline.flatMap(scene=>scene.cues).find(c=>c.blocking?.lightTo==='blackout');
  const cut=silence?(silence.first+(silence.end-silence.first)*silence.blocking.lightAt)*RATE/FPS:last;
  const root=genre==='suspense'?55:genre==='adventure'?65.406:58.270;
  for(let i=first;i<last;i++){
    const t=(i-first)/RATE;
    const envelope=Math.min(1,t*.65,(last-i)/RATE*.8);
    const tension=clamp((i-first)/Math.max(1,cut-first),0,1);
    const hush=i<cut?1:clamp((i-cut)/RATE-.55,0,1)*.36;
    const tremolo=.58+.42*Math.sin(TAU*t*(.72+tension*.032));
    const low=Math.sin(TAU*root*t)*.010;
    const high=.006*(Math.sin(TAU*(root*1.5)*t)+tension*Math.sin(TAU*(root*1.018)*t));
    const tone=(low+high*tremolo)*hush*envelope;
    left[i]+=tone+high*.19*hush*envelope;
    right[i]+=tone-high*.19*hush*envelope;
  }
}

function effect(left,right,at,sound,pan,seed) {
  const [seconds,tone]=SOUNDS[sound]??[sound==='foot'?.24:.36,61];
  const start=Math.round(at*RATE);
  const size=Math.min(Math.round(seconds*RATE),left.length-start);
  const n=noise(seed);
  const breath=sound==='breath'||sound==='wind';
  const dynamics=levels[sound]??.12;
  const wl=Math.sqrt((1-pan)/2),wr=Math.sqrt((1+pan)/2);
  let low=0;
  for(let i=0;i<size;i++){
    const t=i/RATE;
    const white=n();
    low+=(sound==='foot'?.06:.20)*(white-low);
    const envelope=Math.min(1,t*(breath?20:260))*Math.exp(-t/seconds*(breath?2.7:6.3));
    const strike=Math.sin(TAU*t*(tone-19*t));
    const ring=.32*Math.sin(TAU*t*tone*2.13)+.19*Math.sin(TAU*t*tone*3.64);
    const foley=sound==='foot' ? low*.70+strike*.22 :
      breath ? (white-low)*.19+low*.67 : (strike+ring)*.48+low*.52;
    left[start+i]+=wl*foley*dynamics*envelope;
    right[start+i]+=wr*foley*dynamics*envelope;
  }
}

function eventsFor(cue) {
  const beat=cue.blocking;
  if(!beat)return [];
  const items=(beat.events??[]).map(event=>({...event,pan:event.sound==='wind'?-.42:.20}));
  for(const actor of beat.cast){
    for(const fraction of footfallFractions(actor)){
      const x=actor.position[0][1][0];
      items.push({sound:'foot',at:fraction,pan:clamp(x*.18,-.66,.66)});
    }
  }
  return items;
}

// 48 kHz BS.1770 K-weight filters, 400 ms blocks, absolute and relative gates.
// Meter uses actual stereo PCM. The interpolated peak estimate is checked again
// on decoded AAC by the external validation.
function biquad(weights) {
  const [b0,b1,b2,a1,a2]=weights;
  let x1=0,x2=0,y1=0,y2=0;
  return x=>{
    const y=b0*x+b1*x1+b2*x2-a1*y1-a2*y2;
    x2=x1;x1=x;y2=y1;y1=y;
    return y;
  };
}
const shelf=[1.53512485958697,-2.69169618940638,1.19839281085285,-1.69065929318241,.73248077421585];
const pass=[1,-2,1,-1.99004745483398,.99007225036621];

export function loudness(channels) {
  const window=RATE*.4, hop=RATE*.1;
  const sums=new Float64Array(Math.ceil(channels[0].length/hop));
  for(const pcm of channels){
    const high=biquad(shelf), rlb=biquad(pass);
    for(let i=0;i<pcm.length;i++){
      const y=rlb(high(pcm[i]));
      sums[Math.floor(i/hop)]+=y*y;
    }
  }
  const fromEnergy=n=>-.691+10*Math.log10(n);
  const blocks=[];
  for(let i=0;i+window/hop<=sums.length;i++){
    const energy=(sums[i]+sums[i+1]+sums[i+2]+sums[i+3])/window;
    if(fromEnergy(energy)>-70)blocks.push(energy);
  }
  const mean=values=>values.reduce((sum,v)=>sum+v,0)/values.length;
  if(!blocks.length)return -Infinity;
  const gate=mean(blocks)*.10;
  return fromEnergy(mean(blocks.filter(e=>e>gate)));
}

function peakEstimate(channels) {
  let peak=0;
  for(const pcm of channels){
    for(let i=0;i<pcm.length;i++){
      const a=pcm[i-1]??0,b=pcm[i],c=pcm[i+1]??0,d=pcm[i+2]??0;
      peak=Math.max(peak,Math.abs(b));
      for(const t of [.25,.50,.75]){
        const sample=b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
        peak=Math.max(peak,Math.abs(sample));
      }
    }
  }
  return peak;
}

export function mixDirectedAudio(clips,timeline,genre,onMetrics) {
  const frames=timeline.at(-1).end;
  const master=new AudioBuffer({length:frames*RATE/FPS,sampleRate:RATE,numberOfChannels:2});
  const left=master.getChannelData(0),right=master.getChannelData(1);
  for(const [index,scene] of timeline.entries())atmosphere(left,right,scene,index*12+127);
  underscore(left,right,timeline,genre);
  for(const cue of timeline.flatMap(scene=>scene.cues)){
    for(const [i,event] of eventsFor(cue).entries())
      effect(left,right,(cue.first+(cue.end-cue.first)*event.at)/FPS,event.sound,event.pan,cue.index*197+i+19);
    const samples=clips[cue.index].getChannelData(0);
    const start=Math.round(cue.voiceStart*RATE);
    const stop=start+samples.length;
    const radio=cue.blocking?.voice==='radio';
    const power=samples.reduce((sum,s)=>sum+s*s,0)/samples.length;
    const peak=samples.reduce((max,s)=>Math.max(max,Math.abs(s)),0);
    const gain=Math.min(.25/Math.max(.016,Math.sqrt(power)),.76/Math.max(.001,peak));
    const lead=.030*RATE,tail=.24*RATE;
    let low=0,high=0,duck=0;
    for(let i=Math.max(0,start-lead);i<Math.min(left.length,stop+tail);i++){
      const s=samples[i-start]??0;
      duck+=(Math.min(1,Math.abs(s)*gain*13)-duck)*(Math.abs(s)*gain*13>duck?.010:.00022);
      low+=.055*(s-low);
      high+=.32*(s-low-high);
      const voice=(radio?Math.tanh(high*2)*.57:s)*gain;
      left[i]=left[i]*(1-.63*duck)+voice*(radio?.69:.80);
      right[i]=right[i]*(1-.63*duck)+voice*(radio?.81:.80);
    }
  }
  const measured=loudness([left,right]);
  const peak=peakEstimate([left,right]);
  const gain=Math.min(Number.isFinite(measured)?10**((-16-measured)/20):1,10**(-2/20)/Math.max(.001,peak));
  for(const pcm of [left,right])for(let i=0;i<pcm.length;i++)pcm[i]*=gain;
  onMetrics?.({channels:2,gain,lufs:Number.isFinite(measured)?measured+20*Math.log10(gain):null,
    peakDb:20*Math.log10(Math.max(.00001,peak*gain))});
  return master;
}
