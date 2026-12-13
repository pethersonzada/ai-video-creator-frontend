"""Check every rendered film against the frame count, captions and master."""
import argparse
import json
import re
import subprocess
from pathlib import Path

STAMP=r"(\d{2}:\d{2}:\d{2},\d{3})"

def seconds(stamp):
    hours,minutes,rest=stamp.split(":")
    return int(hours)*3600+int(minutes)*60+float(rest.replace(",","."))

def check(file,srt):
    source=subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(file)])
    streams=json.loads(source)["streams"]
    video=next(item for item in streams if item["codec_type"]=="video")
    audio=next(item for item in streams if item["codec_type"]=="audio")
    duration=int(video["nb_frames"])/30
    if (video["codec_name"],video["avg_frame_rate"],audio["codec_name"],audio["channels"],audio["sample_rate"])!=("h264","30/1","aac",2,"48000"):
        raise ValueError(f"Unexpected formats in {file.name}")
    if abs(float(audio["duration"])-duration)>.065:
        raise ValueError(f"AV clock drift in {file.name}")
    cues=[]
    if srt.exists():
        cues=re.findall(STAMP+r" --> "+STAMP,srt.read_text())
        end=-1
        for start,finish in cues:
            a,b=seconds(start),seconds(finish)
            if not 0<=a<b<=duration+.001 or a<end:raise ValueError(f"Invalid cue in {file.name}")
            end=b
    subprocess.run(["ffmpeg","-v","error","-xerror","-i",str(file),"-f","null","-"],check=True)
    loudness=subprocess.run(["ffmpeg","-hide_banner","-i",str(file),"-vn","-af",
        "loudnorm=I=-16:LRA=8:TP=-2:print_format=json","-f","null","-"],capture_output=True,text=True,check=True)
    measurement=json.loads(re.search(r"{\s*\"input_i\".*?}",loudness.stderr,re.S).group(0))
    level=float(measurement["input_i"])
    peak=float(measurement["input_tp"])
    if peak>=0 or (cues and not -25<level<-12):raise ValueError(f"Master outside intended range in {file.name}")
    return dict(file=file.name,duration=duration,frames=int(video["nb_frames"]),width=video["width"],height=video["height"],
                captions=len(cues),audioDriftSeconds=float(audio["duration"])-duration,lufs=level if level>float("-inf") else None,
                truePeakDb=peak if peak>float("-inf") else None)

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("files",nargs="+",type=Path)
    parser.add_argument("--captions",required=True,type=Path)
    parser.add_argument("--report",required=True,type=Path)
    args=parser.parse_args()
    results=[]
    for path in args.files:
        name=path.stem.removesuffix("-hybrid")
        result=check(path,args.captions/(name+".srt"))
        print(json.dumps(result),flush=True)
        results.append(result)
    args.report.write_text(json.dumps(results,indent=2)+"\n")
