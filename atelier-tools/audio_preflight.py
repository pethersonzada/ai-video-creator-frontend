"""Validate source PCM and its AAC encoding BEFORE expensive rendering."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import subprocess
import wave
import numpy as np
from audio_errors import AudioFailure,boundary,guarded_main

RATE=48000
def command(args,code="audio_encode"):
    with boundary(code):
        return subprocess.run(args,check=True,capture_output=True,timeout=120)
def source_pcm(wav,frames):
    if not 1<=frames<=2700:raise AudioFailure("audio_frame_count")
    with wave.open(str(wav),"rb") as file:
        if (file.getnchannels(),file.getsampwidth(),file.getframerate(),file.getnframes())!=(2,2,RATE,frames*1600):
            raise AudioFailure("audio_source_format")
        x=np.frombuffer(file.readframes(file.getnframes()),dtype="<i2").astype(np.float64).reshape(-1,2)/32768
    if not np.isfinite(x).all() or not .0001<float(np.max(np.abs(x)))<=.8:
        raise AudioFailure("audio_source_peak")
    return x
def check_aac(x,encoded):
    probe=json.loads(command(["ffprobe","-v","error","-show_streams","-of","json",str(encoded)],"audio_probe").stdout)
    tracks=probe["streams"]
    if len(tracks)!=1 or (tracks[0]["codec_name"],tracks[0]["sample_rate"],tracks[0]["channels"])!=("aac","48000",2):
        raise AudioFailure("audio_encoded_format")
    if abs(float(tracks[0]["duration"])-len(x)/RATE)>.035:raise AudioFailure("audio_encoded_duration")
    raw=command(["ffmpeg","-nostdin","-v","error","-xerror","-threads","1","-i",str(encoded),"-map","0:a:0","-c:a","pcm_f32le","-f","f32le","pipe:1"],"audio_decode").stdout
    y=np.frombuffer(raw,dtype="<f4").astype(np.float64).reshape(-1,2)
    if len(y)<len(x) or len(y)>len(x)+1024 or not np.isfinite(y).all():raise AudioFailure("audio_decoded_length")
    y=y[:len(x)]
    log=command(["ffmpeg","-nostdin","-hide_banner","-threads","1","-i",str(encoded),"-af","ebur128=peak=true","-f","null","-"],"audio_encoded_metrics").stderr.decode("utf-8","replace")
    lufs=re.findall(r"I:\s*([-\d.]+) LUFS",log)
    peaks=re.findall(r"Peak:\s*([-\d.]+) dBFS",log)
    if not lufs or not peaks:raise AudioFailure("audio_encoded_metrics")
    peak=float(peaks[-1]);loudness=float(lufs[-1])
    if not math.isfinite(peak) or not math.isfinite(loudness) or peak>0:raise AudioFailure("audio_peak")
    def similarity(a,b):
        aa=float(np.sum(a*a));bb=float(np.sum(b*b))
        return (float(np.sum(a*b))/math.sqrt(max(aa*bb,1e-20)),10*math.log10(max(bb,1e-20)/max(aa,1e-20)))
    corr,db=similarity(x,y)
    windows=[]
    for pos in range(0,len(x),RATE):
        a=x[pos:pos+RATE];b=y[pos:pos+RATE]
        if len(a)<RATE//4 or float(np.sqrt(np.mean(a*a)))<.01:continue
        windows.append(similarity(a,b))
    # Detect missing or severely changed narration despite a decodable stream.
    # Conservative tolerances for lossy AAC; no normalization or substitute media.
    if not windows or corr<.90 or abs(db)>2 or any(c<.75 or abs(d)>3 for c,d in windows):
        raise AudioFailure("audio_fidelity")
    return {"lufs":loudness,"true_peak_db":peak,"correlation":corr,"rms_delta_db":db,
            "min_active_window_correlation":min(c for c,d in windows),"max_active_window_rms_delta_db":max(abs(d) for c,d in windows),
            "source_peak":float(np.max(np.abs(x))),"samples":len(x)}
def prepare(wav,output,frames):
    with boundary("audio_source_format"):
        x=source_pcm(wav,frames)
    for attempt in (1,2):
        try:
            command(["ffmpeg","-nostdin","-v","error","-y","-threads","1","-i",str(wav),"-map","0:a:0","-c:a","aac","-b:a","160k","-threads:a","1","-t",str(frames/30),"-movflags","+faststart",str(output)])
            with boundary("audio_report"):
                report=check_aac(x,output)
            report["attempt"]=attempt
            report["source_sha256"]=hashlib.sha256(wav.read_bytes()).hexdigest()
            report["encoded_sha256"]=hashlib.sha256(output.read_bytes()).hexdigest()
            return report
        except AudioFailure as exc:
            output.unlink(missing_ok=True)
            exc.attempt=attempt
            if attempt==2:raise
            exc.emit(retry=True)
if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("wav",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("frames",type=int)
    args=parser.parse_args()
    guarded_main(lambda:print(json.dumps(prepare(args.wav,args.output,args.frames)),flush=True),"audio_report")
