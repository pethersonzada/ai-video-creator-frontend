"""Exact PCM/AAC regression; no inference or rasterization. Synthetic CI files only."""
import hashlib,json,os,re,sys,subprocess
from pathlib import Path
assert os.environ.get("GITHUB_ACTIONS")=="true"
sys.path.insert(0,str(Path(os.environ["AVC_TEST_RENDER_CHECKOUT"])/"atelier-tools"))
from audio_preflight import source_pcm,check_aac,prepare
good,bad,rejected,reference,out=map(Path,sys.argv[1:])
out.mkdir(parents=True,exist_ok=True)
def sha(file):return hashlib.sha256(file.read_bytes()).hexdigest()
assert sha(good/"production.wav")=="231e01e07b141091da09c36e12b544226f7e9a3fd76c0733f372282c65ad509c"
assert sha(bad/"production.wav")=="e4ba481457152f12b3c3367675cfb1bfdf3f87772b7eeb14b1b0e02f26c7d0c3"
assert sha(rejected)=="91f8446fad927f8f4716035f203624cf8bde0a108cbe8c27cc00bfa0ae78f7f0"
assert sha(reference)=="bb14baf547fbee6a3fec348a02e275717354cc04a1c24e36f669764a1ffcc422"
assert sha(good/"production.json")==sha(bad/"production.json")
def cues(path):
    blocks=re.split(r"\r?\n\s*\r?\n",path.read_text().strip()); result=[];prev=0
    for i,block in enumerate(blocks,1):
        lines=block.splitlines(); assert lines[0]==str(i)
        def seconds(s):
            h,m,sec,ms=map(int,re.split("[:,]",s));return h*3600+m*60+sec+ms/1000
        a,b=map(seconds,lines[1].split(" --> "));assert prev<=a<b<=1048/30+.001;prev=b
        result.append("\n".join(lines[2:]))
    return result
assert cues(good/"production.srt")==cues(reference.with_suffix(".srt"))
report={"caption_text_and_order":"PASS","source_pcm_sha256":sha(good/"production.wav"),"timing_identity_to_old_srt":sha(good/"production.srt")==sha(reference.with_suffix(".srt")),"rasterized_frames":0}
try:source_pcm(bad/"production.wav",1048)
except ValueError as e:assert str(e)=="audio_source_peak";report["bad_source"]="REJECTED"
else:raise AssertionError("Invalid PCM accepted")
x=source_pcm(good/"production.wav",1048)
for name,file,expected in (("rejected",rejected,"audio_peak"),("old_reference",reference,"audio_fidelity")):
    track=out/(name+".m4a")
    subprocess.run(["ffmpeg","-nostdin","-v","error","-y","-i",str(file),"-map","0:a:0","-c","copy",str(track)],check=True)
    try:check_aac(x,track)
    except ValueError as e:assert str(e)==expected;report[name+"_against_current_pcm"]=expected
    else:raise AssertionError("Incompatible audio accepted")
report["candidate"]=prepare(good/"production.wav",out/"checked.m4a",1048)
report["status"]="PASS"
report["classification"]="Audio only. Old video not reused because cue/viseme timing differs."
(out/"audio-gate.json").write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
