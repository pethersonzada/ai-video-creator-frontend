"""Synthetic-only validator/ledger replay: no rasterization, no provider, no API serving."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from unittest.mock import patch
import render_media
import render_worker

assert os.environ.get("GITHUB_ACTIONS")=="true"
board_path, mp4_path, srt_path, out_path, revision=sys.argv[1:]
board_path,mp4_path,srt_path,out_path=map(Path,(board_path,mp4_path,srt_path,out_path))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(board_path)=="49d382afbddfd190203e6ac8fb1610eae57dbaa05c55ce5944e33136385afe83"
assert sha(mp4_path)=="bb14baf547fbee6a3fec348a02e275717354cc04a1c24e36f669764a1ffcc422"
board=json.loads(board_path.read_bytes())
profile="cinema-720"
frames=1048
cues=sum(1 for scene in board["scenes"] for shot in scene["shots"] if shot.get("silence") is None)
result={"revision":revision,"verifier_sha256":sha(Path(render_media.__file__)),"board_sha256":sha(board_path),"mp4_sha256":sha(mp4_path),"srt_sha256":sha(srt_path),"expected_frames":frames,"expected_cues":cues,
        "ffmpeg":subprocess.check_output(["ffmpeg","-version"],text=True).splitlines()[0]}
allowed={"subtitle_timestamp","subtitle_file","media_tracks","media_format","media_duration","audio_metrics","audio_peak","subtitle_count","subtitle_format","subtitle_timing"}
def reason(exc):
    value=getattr(exc,"code",str(exc))
    return value if value in allowed else type(exc).__name__
with tempfile.TemporaryDirectory(prefix="avc-media-replay-") as temp:
    root=Path(temp); media=root/"fixture.mp4"
    shutil.copyfile(mp4_path,media);shutil.copyfile(srt_path,media.with_suffix(".srt"))
    try:result["direct"]={"status":"PASS","validation":render_media.verify_media(media,profile,frames,cues)}
    except Exception as exc:result["direct"]={"status":"FAIL","reason":reason(exc)}
    calls=[]
    original=render_worker.verify_media
    def traced(output,p,t,c):
        entry={"profile":p,"frames":t,"cues":c,"mp4_sha256":sha(output),"srt_sha256":sha(output.with_suffix(".srt"))}
        calls.append(entry)
        try:
            value=original(output,p,t,c);entry["status"]="PASS";return value
        except Exception as exc:
            entry.update(status="FAIL",reason=reason(exc));raise
    class Adapter:
        def render(self,board,profile,output,progress,cancelled):
            assert not cancelled()
            shutil.copyfile(media,output);shutil.copyfile(media.with_suffix(".srt"),output.with_suffix(".srt"));progress(frames,frames)
        def render_with_phases(self,board,profile,output,progress,cancelled,phase):
            for step in ("voice","render_preparation"):phase(step)
            phase("rendering",0,frames);phase("encoding",frames,frames);phase("validation")
            self.render(board,profile,output,progress,cancelled)
    ledger=render_worker.Ledger(root/"ledger")
    ident=ledger.submit("synthetic",board,profile,source_job="00000000-0000-4000-8000-000000000001")["id"]
    with patch.object(render_worker,"verify_media",side_effect=traced):state=ledger.run_one(Adapter())
    result.update(ledger_state=state,ledger=ledger.get("synthetic",ident),validator_calls=calls)
    try:
        with ledger.open_result("synthetic",ident) as stream:result["media_accessible"]=hashlib.sha256(stream.read()).hexdigest()==sha(mp4_path)
    except render_worker.RenderError:result["media_accessible"]=False
    if state!="completed":assert not result["media_accessible"]
    # Inject one invalid SRT and require fail-closed behavior under every revision.
    media.with_suffix(".srt").write_text("1\n00:00:00,000 --> 00:00:00,999\nSynthetic invalid subtitle.\n")
    bad=ledger.submit("synthetic",board,profile)["id"]
    with patch.object(render_worker,"verify_media",side_effect=traced):bad_state=ledger.run_one(Adapter())
    assert bad_state=="failed"
    try:
        ledger.open_result("synthetic",bad)
    except render_worker.RenderError:result["invalid_media_blocked"]=True
    else:raise AssertionError("invalid media exposed")
out_path.write_text(json.dumps(result,indent=2))
print(json.dumps(result,indent=2))
