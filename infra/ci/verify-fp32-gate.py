"""Verify archived successful multi-host gate, never reuse media as a new production."""
import hashlib,json,sys
from pathlib import Path
root=Path(sys.argv[1]);files=sorted(root.rglob("voice-gate.json"))
assert len(files)==3
expected={"frontend":"1789c99919a342aca411511885663aaf6dc982fb","backend":"a5887a32ddb1c814aef01d8be9a1c5d8526c2893","atelier":"43cfb04ebe3e9cfbb54d86bd18bef5ebc766adb2"}
cpus=set()
for file in files:
    data=json.loads(file.read_text())
    revisions=dict(line.split("=",1) for line in (file.parent.parent/"native-evidence/revisions.txt").read_text().splitlines())
    assert revisions==expected
    cpu=next(line.split(":",1)[1].strip() for line in (file.parent/"cpu.txt").read_text().splitlines() if line.startswith("Model name:"))
    cpus.add(cpu)
    assert data["board_sha256"]=="49d382afbddfd190203e6ac8fb1610eae57dbaa05c55ce5944e33136385afe83"
    assert data["all_pass"] and len(data["runs"])==3
    for r in data["runs"]:
        assert r["exit_code"]==0 and r["voice_timeline"]==r["audio_preflight"]=="PASS"
        assert r["frames"]==1049 and r["captions"]==8 and r["samples"]==r["frames"]*1600
        assert r["true_peak_db"]<=0 and r["correlation"]>.9995
        trial=file.parent/f"trial-{r['trial']}.mp4.voice-check"
        assert set(r["hashes"])=={"production.json","production.voice.json","production.srt","production.wav","production.m4a"}
        for name,digest in r["hashes"].items():
            assert hashlib.sha256((trial/name).read_bytes()).hexdigest()==digest
        assert r["hashes"]["production.json"]=="7728390375ffaf15a69e0ad40cc53a056beacdb4d204c2fa61c4903d9f6f532b"
        assert r["hashes"]["production.voice.json"]=="950fad3a8c239871f8d73d6b3b2e2cf4cfde1918075376d9e048052fc985450f"
        assert r["hashes"]["production.srt"]=="1d550b0876c3f9762d56d6545b9e7f3102488d74d81fe3b6bf77518898a7e84e"
    print(cpu, "3/3 verified")
assert len(cpus)==3 and all(any(s in c for c in cpus) for s in ("6975P-C","7763","9V74"))
print("PASS: 9 archived voice/AAC trials; fresh same-host synthesis still mandatory")
