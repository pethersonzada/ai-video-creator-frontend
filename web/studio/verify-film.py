import json,re
from pathlib import Path
data=json.loads(Path("ffprobe.json").read_text())
v=next(s for s in data["streams"] if s["codec_type"]=="video")
a=next(s for s in data["streams"] if s["codec_type"]=="audio")
assert (v["width"],v["height"],v["codec_name"],a["codec_name"])==(720,1280,"h264","aac")
assert v["r_frame_rate"]=="30/1"
assert int(v["nb_read_frames"])==2250
assert abs(float(v["duration"])-75)<.06
assert abs(float(a["duration"])-float(v["duration"]))<.1
assert int(a["sample_rate"])==48000
assert abs(float(data["format"]["duration"])-75)<.15
srt=Path("legendas.srt").read_text()
def seconds(s):
    h,m,sec,ms=map(int,re.split("[:,]",s))
    return h*3600+m*60+sec+ms/1000
pairs=re.findall(r"(\d\d:\d\d:\d\d,\d\d\d) --> (\d\d:\d\d:\d\d,\d\d\d)",srt)
assert len(pairs)==11
previous=0
for x,y in pairs:
    start,end=seconds(x),seconds(y)
    assert previous<=start<end<=75
    previous=end
assert previous>60
levels=Path("audio-levels.txt").read_text()
mean=float(re.search(r"mean_volume: ([-\d.]+) dB",levels).group(1))
peak=float(re.search(r"max_volume: ([-\d.]+) dB",levels).group(1))
assert -45<mean<-3 and -12<peak<=0
print(f"PASS: {v['nb_read_frames']} decoded frames, 75s, H264/AAC, audio/video aligned; 11 SRT cues, mean {mean} dB, peak {peak} dB")
