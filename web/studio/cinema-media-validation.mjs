import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';

const directory = '../cinema-artifacts';
const reports = JSON.parse(await fs.readFile(`${directory}/export-metrics.json`,'utf8'));
const toSeconds = stamp => {
  const [hh,mm,ss,ms] = stamp.split(/[:,]/).map(Number);
  return hh*3600+mm*60+ss+ms/1000;
};

for (const {name,width,cues,exports} of reports) {
  const movie = `${directory}/${name}.mp4`;
  const srt = await fs.readFile(`${directory}/${name}.srt`,'utf8');
  const probe = JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',movie]));
  const video = probe.streams.find(stream=>stream.codec_type==='video');
  const audio = probe.streams.find(stream=>stream.codec_type==='audio');
  assert.deepEqual([video.width,video.height,video.codec_name,video.avg_frame_rate,audio.codec_name,audio.sample_rate],
    [width,width*16/9,'h264','30/1','aac','48000']);
  assert.ok(probe.format.format_name.split(',').includes('mp4'));
  assert.equal(Number(video.nb_frames),exports[0].totalFrames);
  assert.ok(Math.abs(Number(video.duration)-Number(audio.duration))<.065);
  const timestamps = [...srt.matchAll(/(\d\d:\d\d:\d\d,\d\d\d) --> (\d\d:\d\d:\d\d,\d\d\d)\r?\n([^\r\n]+)/g)];
  assert.equal(timestamps.length,cues.length);
  for (const [index,[,first,last,text]] of timestamps.entries()) {
    assert.equal(text,cues[index].text);
    assert.ok(Math.abs(toSeconds(first)-cues[index].voiceStart)<.0011);
    assert.ok(Math.abs(toSeconds(last)-cues[index].voiceEnd)<.0011);
    assert.ok(toSeconds(last)<=Number(video.duration));
    if(index)assert.ok(toSeconds(first)>=toSeconds(timestamps[index-1][2]));
  }
  execFileSync('ffmpeg',['-v','error','-xerror','-i',movie,'-map','0:v:0','-map','0:a:0','-f','null','-']);
  await fs.writeFile(`${directory}/${name}-ffprobe.json`,JSON.stringify(probe,null,2));
  console.log(`PASS: ${name}, complete decode, ${video.nb_frames} frames and ${cues.length} synchronized captions.`);
}
