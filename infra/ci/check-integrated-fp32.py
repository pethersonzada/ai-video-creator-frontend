"""Independent functional acceptance, dynamic timeline; no quantized media identity."""
import hashlib,json,sys,subprocess,re
from pathlib import Path
p=Path(sys.argv[1])
def sha(x):return hashlib.sha256(x.read_bytes()).hexdigest()
ledger=json.loads((p/"render-ledger.json").read_text())
assert len(ledger)==1
r=ledger[0]
assert r["state"]=="completed" and r["frames"]>0 and r["frames"]==r["total"]==r["planned_frames"]==r["processed_frames"]
files=[p/x for x in ("live-production.mp4","live-exported.mp4","worker-only.mp4","synthetic-validation/fixture.mp4")]
assert all(sha(x)==r["digest"] and x.stat().st_size==r["bytes"] for x in files)
media=json.loads(subprocess.check_output(["ffprobe","-v","error","-count_frames","-show_streams","-of","json",str(files[1])]))
v=next(x for x in media["streams"] if x["codec_type"]=="video")
a=next(x for x in media["streams"] if x["codec_type"]=="audio")
assert (v["codec_name"],v["width"],v["height"],v["r_frame_rate"],int(v["nb_read_frames"]))==("h264",720,1280,"30/1",r["frames"])
assert a["codec_name"]=="aac" and a["sample_rate"]=="48000"
assert abs(float(v["duration"])-float(a["duration"]))<=.065
srt=(p/"synthetic-validation/fixture.srt").read_text()
cues=re.split(r"\r?\n\s*\r?\n",srt.strip());assert len(cues)==8
board=json.loads((p/"render-benchmark-board.json").read_text())
for scene in board["scenes"]:
    for shot in scene["shots"]:
        if shot.get("line"):assert shot["line"] in srt
assert "render/playback/export/share=PASS" in (p/"live-functional.txt").read_text()
assert "export_digest_matches_server=PASS" in (p/"live-export.txt").read_text()
memory=json.loads((p/"pipeline-memory.json").read_text())
assert memory["voice_seen"] and memory["raster_seen"] and memory["voice_raster_overlap_samples"]==0
assert memory["final"]["voice_processes"]==memory["final"]["raster_processes"]==memory["final"]["atelier_parent"]==0
subprocess.run(["ffmpeg","-nostdin","-v","error","-xerror","-i",str(files[1]),"-f","null","-"],check=True)
(p/"fp32-functional.json").write_text(json.dumps({"functional":"PASS","frames":r["frames"],"duration_seconds":float(v["duration"]),"captions":len(cues),"digest":r["digest"],"resource_release":"PASS","oracle_compatible":False,"performance":(p/"live-render-performance.txt").read_text().strip()},indent=2))
