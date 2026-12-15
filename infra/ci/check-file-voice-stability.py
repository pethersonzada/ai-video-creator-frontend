"""Gate the candidate's unchanged FP32 audio contract across independent hosts."""
import hashlib,json,sys
from pathlib import Path
out=Path(sys.argv[1])
data=json.loads((out/"voice-gate.json").read_text())
assert data["all_pass"] and len(data["runs"])==3
fixed={"production.json":"7728390375ffaf15a69e0ad40cc53a056beacdb4d204c2fa61c4903d9f6f532b","production.voice.json":"950fad3a8c239871f8d73d6b3b2e2cf4cfde1918075376d9e048052fc985450f","production.srt":"1d550b0876c3f9762d56d6545b9e7f3102488d74d81fe3b6bf77518898a7e84e"}
for trial in data["runs"]:
    assert trial["exit_code"]==0 and trial["frames"]==1049 and trial["captions"]==8
    assert trial["samples"]==1049*1600 and trial["true_peak_db"]<=0 and trial["correlation"]>.9995
    assert trial["audio_preflight"]==trial["voice_timeline"]=="PASS"
    for name,digest in fixed.items():assert trial["hashes"][name]==digest
    for name,digest in trial["hashes"].items():
        assert hashlib.sha256((out/f"trial-{trial['trial']}.mp4.voice-check"/name).read_bytes()).hexdigest()==digest
assert all(len({t["hashes"][name] for t in data["runs"]})==1 for name in data["runs"][0]["hashes"])
(out/"stability.json").write_text(json.dumps({"candidate":"65bb2fa2c3accd7a96c0f4854213847f11c849b5","status":"PASS","trials":3,"hashes":data["runs"][0]["hashes"]},indent=2))
