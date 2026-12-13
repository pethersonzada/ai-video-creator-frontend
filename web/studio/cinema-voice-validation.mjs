import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import fs from 'node:fs/promises';

const dir=process.env.CINEMA_OUTPUT??'../cinema-voice-artifacts';
const packs=process.argv.slice(2);
const stamp=value=>value.split(/[:,]/).map(Number).reduce((n,a,i)=>n+a*[3600,60,1,.001][i],0);
for(const pack of packs){
  for(const record of JSON.parse(await fs.readFile(dir+'/voz-'+pack+'-export.json','utf8'))){
    const base=dir+'/'+record.name;
    const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',base+'.mp4']));
    const video=probe.streams.find(s=>s.codec_type==='video');
    const audio=probe.streams.find(s=>s.codec_type==='audio');
    assert.deepEqual([video.width,video.height,video.codec_name,video.avg_frame_rate,audio.codec_name,audio.channels,audio.sample_rate],
      [record.width,record.width*16/9,'h264','30/1','aac',2,'48000']);
    const config=record.exportLog.find(row=>row.event==='EXPORT_CONFIG');
    assert.equal(Number(video.nb_frames),config.totalFrames);
    const seconds=Number(video.duration);
    assert.ok(Math.abs(seconds-Number(audio.duration))<.065);
    if(record.kind==='full'){
      assert.ok(seconds>=25&&seconds<=46);
      const voices=record.exportLog.filter(row=>row.event==='VOICE_METRICS');
      assert.deepEqual(new Set(voices.map(row=>row.voice)),new Set(['pm_santa','pf_dora','pm_alex']));
      assert.ok(voices.every(row=>row.tokens>2));
    }
    const matches=[...(await fs.readFile(base+'.srt','utf8')).matchAll(
      /(\d\d:\d\d:\d\d,\d\d\d) --> (\d\d:\d\d:\d\d,\d\d\d)\r?\n([^\n\r]+)/g)];
    assert.equal(matches.length,record.cues.length);
    for(const [i,[,first,last,line]] of matches.entries()){
      const cue=record.cues[i];
      assert.ok(line.endsWith(cue.text));
      if(cue.speakerName)assert.ok(line.startsWith(cue.speakerName));
      assert.ok(Math.abs(stamp(first)-cue.voiceStart)<.0011&&Math.abs(stamp(last)-cue.voiceEnd)<.0011);
      assert.ok(stamp(last)<=seconds&&(i===0||stamp(first)>=stamp(matches[i-1][2])));
    }
    execFileSync('ffmpeg',['-v','error','-xerror','-i',base+'.mp4','-map','0:v:0','-map','0:a:0','-f','null','-']);
    const loudness=spawnSync('ffmpeg',['-hide_banner','-i',base+'.mp4','-vn','-af',
      'loudnorm=I=-16:LRA=7:TP=-2:print_format=json','-f','null','-'],{encoding:'utf8'});
    assert.equal(loudness.status,0);
    const master=JSON.parse(loudness.stderr.match(/\{[\s\S]*?"input_i"[\s\S]*?\}/)[0]);
    assert.ok(Number(master.input_tp)<-.2);
    if(record.kind==='full')assert.ok(Number(master.input_i)>-23&&Number(master.input_i)<-13);
    await fs.writeFile(base+'-ffprobe.json',JSON.stringify({...probe,decodedMaster:master},null,2));
    console.log('PASS MP4/SRT',record.name,seconds,video.nb_frames,master.input_i,master.input_tp);
  }
}
