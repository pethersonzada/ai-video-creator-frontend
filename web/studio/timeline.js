export const FPS = 30;
export const AUDIO_RATE = 48000;
const LEAD = .11;
const TAIL = .23;

export function makeTimeline(scenes, durations, fps = FPS) {
  if (durations.length !== scenes.reduce((total, scene) => total + scene.lines.length, 0))
    throw Error('Quantidade de áudios diferente da quantidade de falas.');
  let totalFrames = 0;
  let index = 0;
  return scenes.map(scene => {
    const start = totalFrames;
    const cues = scene.lines.map(text => {
      const seconds = durations[index];
      if (!Number.isFinite(seconds) || seconds <= 0) throw Error('Duração da voz inválida.');
      const first = totalFrames;
      totalFrames += Math.ceil((LEAD + seconds + TAIL) * fps);
      return { text, first, end: totalFrames, index: index++,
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
    const pitch = [98, 110, 130.81, 146.83, 98][index];
    for (let i = 0; i < length; i += 1) {
      const t = i / rate;
      const envelope = Math.min(1, t * 19) * Math.exp(-t * 4.8);
      audio[start + i] += .061 * envelope * (Math.sin(t * pitch * 2 * Math.PI) +
        .28 * Math.sin(t * pitch * 3 * Math.PI));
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
  for (const cue of timeline.flatMap(scene => scene.cues)) {
    const samples = clips[cue.index].getChannelData(0);
    const offset = Math.round(cue.voiceStart * AUDIO_RATE);
    let peak = .001;
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
    for (let i = 0; i < samples.length; i += 1)
      channel[offset + i] = Math.max(-.96, Math.min(.96, channel[offset + i] + samples[i] * .86 / peak));
  }
  return audio;
}
