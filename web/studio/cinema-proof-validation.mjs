import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import fs from 'node:fs/promises';

const dir=process.env.CINEMA_OUTPUT??'../cinema-artifacts';
const files=JSON.parse(await fs.readFile(`${dir}/aviso-export.json`,'utf8'));
const seconds=stamp=>{
  const [h,m,s,ms]=stamp.split(/[:,]/).map(Number);
  return h*3600+m*60+s+ms/1000;
};
for(const file of files){
  const base=`${dir}/${file.name}`;
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',base+'.mp4']));
  const video=probe.streams.find(s=>s.codec_type==='video');
  const audio=probe.streams.find(s=>s.codec_type==='audio');
  assert.deepEqual([video.width,video.height,video.codec_name,video.avg_frame_rate,audio.codec_name,audio.sample_rate],
    [file.width,file.width*16/9,'h264','30/1','aac','48000']);
  const config=file.exportLog.find(r=>r.event==='EXPORT_CONFIG');
  const secondsVideo=Number(video.duration);
  assert.equal(Number(video.nb_frames),config.totalFrames);
  if(file.full)assert.ok(secondsVideo>=25&&secondsVideo<=40);
  assert.ok(Math.abs(secondsVideo-Number(audio.duration))<.065);
  const srt=await fs.readFile(base+'.srt','utf8');
  const timecodes=[...srt.matchAll(/(\d\d:\d\d:\d\d,\d\d\d) --> (\d\d:\d\d:\d\d,\d\d\d)\r?\n([^\n\r]+)/g)];
  assert.equal(timecodes.length,file.cues.length);
  for(const [i,[,start,end,caption]] of timecodes.entries()){
    const cue=file.cues[i];
    assert.ok(caption.endsWith(cue.text));
    assert.ok(!cue.speakerName||caption.startsWith(cue.speakerName));
    assert.ok(Math.abs(seconds(start)-cue.voiceStart)<.0011&&Math.abs(seconds(end)-cue.voiceEnd)<.0011);
    assert.ok(seconds(end)<=secondsVideo);
    if(i)assert.ok(seconds(start)>=seconds(timecodes[i-1][2]));
  }
  execFileSync('ffmpeg',['-v','error','-xerror','-i',base+'.mp4','-map','0:v:0','-map','0:a:0','-f','null','-']);
  const loudness=spawnSync('ffmpeg',['-hide_banner','-i',base+'.mp4','-vn','-af','volumedetect','-f','null','-'],{encoding:'utf8'});
  assert.equal(loudness.status,0);
  const peak=Number(loudness.stderr.match(/max_volume: (-?[0-9.]+) dB/)?.[1]);
  assert.ok(Number.isFinite(peak)&&peak<0,'Final AAC clipped or had no measurable peak');
  await fs.writeFile(base+'-ffprobe.json',JSON.stringify({...probe,peakDbFS:peak},null,2));
  console.log(`PASS: ${file.name}, ${video.nb_frames} frames, ${file.cues.length} synchronized captions.`);
}
