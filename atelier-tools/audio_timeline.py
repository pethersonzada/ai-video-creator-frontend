"""Check the actual produced timeline against its own PCM, captions and 30fps visemes."""
import json,math,re,sys,wave
from pathlib import Path
from audio_errors import AudioFailure,guarded_main
RATE=48000
FPS=30
def require(condition):
    if not condition:raise AudioFailure("voice_timeline","ValueError")
def check(initial,timed,frames):
    source=json.loads(initial.read_text())["shots"]
    result=json.loads(timed.read_text())["shots"]
    stamps=json.loads(timed.with_suffix(".voice.json").read_text())
    require(len(source)==len(result) and len(stamps)==sum(bool(s.get("caption")) for s in source))
    with wave.open(str(timed.with_suffix(".wav")),"rb") as wav:
        require((wav.getframerate(),wav.getnframes(),wav.getsampwidth(),wav.getnchannels())==(RATE,frames*1600,2,2))
    blocks=re.split(r"\r?\n\s*\r?\n",timed.with_suffix(".srt").read_text().strip())
    require(len(blocks)==len(stamps))
    pos=0;i=0
    def millis(text):
        m=re.fullmatch(r"(\d\d):(\d\d):(\d\d),(\d{3})",text)
        require(m is not None)
        h,mn,s,ms=map(int,m.groups());require(mn<60 and s<60)
        return (h*3600+mn*60+s)*1000+ms
    for before,after in zip(source,result):
        require({k:v for k,v in before.items() if k!="seconds"}=={k:v for k,v in after.items() if k!="seconds"})
        duration=after["seconds"];n=round(duration*FPS)
        require(n>0 and abs(duration*FPS-n)<1e-6)
        if before.get("caption"):
            stamp=stamps[i];lines=blocks[i].splitlines()
            start,end=stamp["first"],stamp["last"]
            require(math.isfinite(start) and math.isfinite(end) and abs(start-(pos/FPS+.18))<1/RATE and start<end<=(pos+n)/FPS)
            samples=round((end-start)*RATE)
            require(samples>0 and abs((end-start)*RATE-samples)<1e-5)
            mouth=stamp["mouth"]
            require(len(mouth)==math.ceil(samples/1600) and all(type(x) in (int,float) and math.isfinite(x) and 0<=x<=1 for x in mouth))
            require(any(x>0 for x in mouth))
            require(lines[0]==str(i+1))
            times=lines[1].split(" --> ");require(len(times)==2)
            require(abs(millis(times[0])-round(start*1000))<=1 and abs(millis(times[1])-round(end*1000))<=1)
            speaker=before.get("speaker","narrator")
            caption=("" if speaker=="narrator" else speaker.capitalize()+" — ")+before["caption"]
            require("\n".join(lines[2:])==caption)
            i+=1
        pos+=n
    require(pos==frames and i==len(stamps))
if __name__=="__main__":
    guarded_main(lambda:check(Path(sys.argv[1]),Path(sys.argv[2]),int(sys.argv[3])),"voice_timeline")
