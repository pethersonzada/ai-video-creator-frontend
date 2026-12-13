import {
  AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output,
  canEncodeAudio, canEncodeVideo,
} from 'mediabunny';
import { createComposite } from './composite.js';
import { makeTimeline, mixAudio, FPS, AUDIO_RATE } from './timeline.js';

const yieldToBrowser = () => new Promise(resolve => setTimeout(resolve, 0));

export async function renderMovie(board, width, progress, signal, options={}) {
  const height = width * 16 / 9;
  const videoOptions = { width, height, frameRate: FPS, bitrate: width === 1080 ? 7600000 : 3800000 };
  if (!(await canEncodeVideo('avc', videoOptions)))
    throw Error('O navegador não oferece codificação H.264 nessa resolução. Tente Chrome ou Edge, ou use 720p.');
  if (!(await canEncodeAudio('aac', { sampleRate: AUDIO_RATE, numberOfChannels: 1 }))) {
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
    registerAacEncoder();
  }
  signal.throwIfAborted();

  progress('Preparando voz em português');
  const { voice } = await import('./speech.js');
  const session = await voice(progress,options.voiceId);
  const texts = board.scenes.flatMap(scene => scene.lines);
  const clips = [];
  const decoder = new OfflineAudioContext(1, 1, AUDIO_RATE);
  for (const [index, text] of texts.entries()) {
    signal.throwIfAborted();
    progress(`Narrando fala ${index + 1} de ${texts.length}`);
    await yieldToBrowser();
    const wav = await session.predict(text);
    clips.push(await decoder.decodeAudioData(await wav.arrayBuffer()));
  }
  const timeline = makeTimeline(board.scenes, clips.map(clip => clip.duration), FPS, board.duration);
  const totalFrames = timeline.at(-1).end;
  options.onTimeline?.(timeline);

  const canvas = document.createElement('canvas');
  const composite = createComposite(canvas, board, width, height);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  try {
    const video = new CanvasSource(canvas, { codec: 'avc', bitrate: videoOptions.bitrate, keyFrameInterval: 2 });
    const audio = new AudioBufferSource({ codec: 'aac', bitrate: 128000 });
    output.addVideoTrack(video, { frameRate: FPS });
    output.addAudioTrack(audio);
    await output.start();
    await audio.add(mixAudio(clips, timeline));
    audio.close();
    for (const [index, scene] of timeline.entries()) {
      for (const cue of scene.cues) {
        for (let frame = cue.first; frame < cue.end; frame += 1) {
          signal.throwIfAborted();
          if ((frame - scene.first) % 12 === 0) {
            progress(`Renderizando cena ${index + 1} de ${timeline.length} · ${Math.floor(frame / totalFrames * 100)}%`,
              frame / totalFrames);
            await yieldToBrowser();
          }
          composite.draw(scene.action, frame / FPS,
            (frame - scene.first) / (scene.end - scene.first), cue.text, index === 0, (frame / FPS - cue.voiceStart) / (cue.voiceEnd - cue.voiceStart),
            cue.blocking, (frame - cue.first) / (cue.end - cue.first));
          await video.add(frame / FPS, 1 / FPS);
        }
      }
    }
    signal.throwIfAborted();
    progress('Finalizando MP4', 1);
    video.close();
    await output.finalize();
    return new Blob([output.target.buffer], { type: 'video/mp4' });
  } catch (error) {
    await output.cancel();
    throw error;
  } finally {
    composite.dispose();
  }
}
