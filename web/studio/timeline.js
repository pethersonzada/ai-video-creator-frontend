import { SOUNDS, timedSounds } from './blocking.js';

export const FPS = 30;
export const AUDIO_RATE = 48000;
const LEAD = .11;
const TAIL = .23;

export function makeTimeline(scenes, durations, fps = FPS, targetSeconds, {extend=false}={}) {
  if (durations.length !== scenes.reduce((total, scene) => total + scene.lines.length, 0))
    throw Error('Quantidade de áudios diferente da quantidade de falas.');
  const frames = durations.map(seconds => {
    if (!Number.isFinite(seconds) || seconds <= 0) throw Error('Duração da voz inválida.');
    return Math.ceil((LEAD + seconds + TAIL) * fps);
  });
  let spare = targetSeconds === undefined ? 0 : Math.round(targetSeconds * fps) -
    frames.reduce((total, length) => total + length, 0);
  if(extend)spare=Math.max(0,spare);
  if (spare < 0) throw Error('A narração excede a duração. Encurte as falas ou aumente a duração.');
  let totalFrames = 0;
  let index = 0;
  return scenes.map(scene => {
    const start = totalFrames;
    const cues = scene.lines.map((text, line) => {
      const seconds = durations[index];
      const first = totalFrames;
      totalFrames += frames[index] + Math.floor(spare / frames.length) + Number(index < spare % frames.length);
      return { text, first, end: totalFrames, index: index++, blocking: scene.blocking?.[line],speaker:scene.blocking?.[line]?.speaker,
        voiceStart: first / fps + LEAD, voiceEnd: first / fps + LEAD + seconds };
    });
    return { ...scene, first: start, end: totalFrames, cues };
  });
}

function score(audio, timeline) {
  const rate = AUDIO_RATE;
  for (const [index, scene] of timeline.entries()) {
    const start = Math.round(scene.first * rate / FPS);
    const length = Math.min(Math.round(rate * 1.15), audio.length - start);
    const mode = scene.direction?.sound;
    const pitch = { ping: 220, metal: 144, surge: 72, calm: 110 }[mode] ??
      [98, 110, 130.81, 146.83, 98][index];
    if (mode) {
      const ambient = Math.round((scene.end - scene.first) * rate / FPS);
      for (let i = 0; i < ambient; i += 1) {
        const t = i / rate;
        const edge = Math.min(1, t * 3, (ambient - i) / rate * 3);
        audio[start + i] += .023 * edge * (Math.sin(t * 2 * Math.PI * pitch / 3) +
          .38 * Math.sin(t * 2 * Math.PI * pitch / 2));
      }
    }
    if (scene.blocking) continue;
    for (let i = 0; i < length; i += 1) {
      const t = i / rate;
      const envelope = Math.min(1, t * 19) * Math.exp(-t * 4.8);
      const extra = mode === 'metal' ? .19 * Math.sin(t * pitch * 10.3) :
        mode === 'surge' ? .23 * Math.sin(t * (660 + t * 430)) : 0;
      audio[start + i] += .061 * envelope * (Math.sin(t * pitch * 2 * Math.PI) +
        .28 * Math.sin(t * pitch * 3 * Math.PI) + extra);
    }
  }
}

export function mixAudio(clips, timeline) {
  const frames = timeline.at(-1).end;
  const audio = new AudioBuffer({
    length: Math.round(frames / FPS * AUDIO_RATE), sampleRate: AUDIO_RATE, numberOfChannels: 1,
  });
  const channel = audio.getChannelData(0);
  score(channel, timeline);
  for (const event of timedSounds(timeline)) {
    const [seconds, pitch] = SOUNDS[event.sound];
    const start = Math.round(event.frame * AUDIO_RATE / FPS);
    const length = Math.min(channel.length - start, Math.round(seconds * AUDIO_RATE));
    const soft = ['current', 'gate', 'wake', 'breath','wind','trip'].includes(event.sound);
    for (let i = 0; i < length; i++) {
      const t = i / AUDIO_RATE;
      const n = Math.sin(i * 12.9898) * Math.sin(i * 78.233);
      const envelope = Math.min(1, t * (soft ? 20 : 230)) * Math.exp(-3.9 * t / seconds);
      const ring = Math.sin(t * Math.PI * 2 * (pitch - t * 29)) + .31 * Math.sin(t * pitch * 13.2);
      channel[start + i] += (soft ? .105 : .22) * envelope * (.74 * ring + .27 * n);
    }
  }
  for (const cue of timeline.flatMap(scene => scene.cues)) {
    const samples = clips[cue.index].getChannelData(0);
    const offset = Math.round(cue.voiceStart * AUDIO_RATE);
    const radio=cue.blocking?.voice==='radio';
    let low=0, high=0, peak=.001;
    const spoken=radio?samples.map(s=>{
      low+=.032*(s-low);
      high+=.31*(s-low-high);
      return high*.9+Math.tanh(high*8)*.06;
    }):samples;
    for (const sample of spoken) peak=Math.max(peak,Math.abs(sample));
    for (let i=0;i<spoken.length;i++)
      channel[offset+i]=Math.max(-.96,Math.min(.96,channel[offset+i]*.40+spoken[i]*(radio?.73:.86)/peak));
  }
  return audio;
}
