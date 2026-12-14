"""Synthetic audio-only regression. No browser, rasterization, API or provider."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
assert os.environ.get("GITHUB_ACTIONS")=="true"
atelier=Path(os.environ["AVC_TEST_RENDER_CHECKOUT"])
sys.path.insert(0,str(atelier/"atelier-tools"))
from audio_preflight import source_pcm,check_aac,prepare
sys.path.insert(0,os.environ["AVC_BACKEND_CHECKOUT"])
from render_media import verify_media,MediaValidationError

board,rejected,reference,out=map(Path,sys.argv[1:])
out.mkdir(parents=True,exist_ok=True)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def cmd(*args):return subprocess.check_output(list(map(str,args)))
assert sha(board)=="49d382afbddfd190203e6ac8fb1610eae57dbaa05c55ce5944e33136385afe83"
assert sha(rejected)=="91f8446fad927f8f4716035f203624cf8bde0a108cbe8c27cc00bfa0ae78f7f0"
assert sha(reference)=="bb14baf547fbee6a3fec348a02e275717354cc04a1c24e36f669764a1ffcc422"
assert sha(rejected.with_suffix(".srt"))==sha(reference.with_suffix(".srt"))=="a6852facbb94b04a3ff1879fa05aee913b202b7582bb43d6e4e23673a392b1ab"
report={"board_sha256":sha(board),"rejected_sha256":sha(rejected),"reference_sha256":sha(reference),"ffmpeg":cmd("ffmpeg","-version").decode().splitlines()[0]}
try:verify_media(rejected,"cinema-720",1048,8)
except MediaValidationError as exc:assert exc.code=="audio_peak";report["rejected_verifier"]=exc.code
else:raise AssertionError("Rejected media accepted")
report["reference_validation"]=verify_media(reference,"cinema-720",1048,8)
plan=out/"production.json"
subprocess.run(["node","--input-type=module","-e",'import fs from "node:fs";import {atelierFromProduction} from "./atelier/production.js";fs.writeFileSync(process.argv[2],JSON.stringify(atelierFromProduction(JSON.parse(fs.readFileSync(process.argv[1],"utf8")))))',str(board.resolve()),str(plan.resolve())],cwd=atelier/"web",check=True)
timed=out/"timed"
started=time.monotonic()
subprocess.run([sys.executable,str(atelier/"atelier-tools/audio.py"),"--assets",os.environ["AVC_TEST_RENDER_ASSETS"],"--out",str(timed),str(plan)],check=True)
report["voice_seconds"]=time.monotonic()-started
wav=timed/"production.wav";x=source_pcm(wav,1048)
assert sha(timed/"production.srt")==sha(reference.with_suffix(".srt"))
for name,file in [("reference",reference),("rejected",rejected)]:
    track=out/(name+".m4a")
    cmd("ffmpeg","-nostdin","-v","error","-y","-i",file,"-map","0:a:0","-c","copy",track)
    try:report[name+"_preflight"]=check_aac(x,track)
    except ValueError as exc:report[name+"_preflight"]={"rejected":str(exc)}
assert "rejected" not in report["reference_preflight"]
assert report["rejected_preflight"]["rejected"]=="audio_peak"
audio=out/"checked.m4a"
started=time.monotonic()
report["candidate_preflight"]=prepare(wav,audio,1048)
report["preflight_seconds"]=time.monotonic()-started
rebuilt=out/"diagnostic-rebuilt.mp4"
# A diagnostic remux only: never upload this as an actual Android export.
cmd("ffmpeg","-nostdin","-v","error","-y","-i",rejected,"-i",audio,"-t",str(1048/30),"-map","0:v:0","-map","1:a:0","-c:v","copy","-c:a","copy","-movflags","+faststart",rebuilt)
shutil.copyfile(timed/"production.srt",rebuilt.with_suffix(".srt"))
def trackhash(file,track):return cmd("ffmpeg","-nostdin","-v","error","-i",file,"-map",track,"-c","copy","-f","hash","-hash","sha256","-").decode().strip()
assert trackhash(rebuilt,"0:v:0")==trackhash(rejected,"0:v:0")==trackhash(reference,"0:v:0")
assert trackhash(rebuilt,"0:a:0")==trackhash(audio,"0:a:0")
report["video_track_identity"]=True
report["validated_audio_packet_identity"]=True
report["rebuilt_validation"]=verify_media(rebuilt,"cinema-720",1048,8)
report["rebuilt_sha256"]=sha(rebuilt)
report["classification"]="synthetic diagnostic remux, not Android export"
report["rasterized_frames"]=0
(out/"audio-regression.json").write_text(json.dumps(report,indent=2))
print(json.dumps(report,indent=2))
