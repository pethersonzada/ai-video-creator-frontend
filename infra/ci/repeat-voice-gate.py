"""Three independent complete syntheses using the actual pinned production entrypoint.
Only synthetic CI board. No provider, no reused timing, no rendering."""
import hashlib,json,os,subprocess,sys,time,platform
from pathlib import Path
assert os.environ.get("GITHUB_ACTIONS")=="true"
board,out=map(lambda s:Path(s).resolve(),sys.argv[1:])
assert hashlib.sha256(board.read_bytes()).hexdigest()=="49d382afbddfd190203e6ac8fb1610eae57dbaa05c55ce5944e33136385afe83"
out.mkdir(mode=0o700,parents=True,exist_ok=True)
web=Path(os.environ["AVC_TEST_RENDER_CHECKOUT"])/"web"
python=os.environ["AVC_TEST_RENDER_PYTHON"]
node=os.environ["AVC_TEST_RENDER_NODE"]
assets=os.environ["AVC_TEST_RENDER_ASSETS"]
env={k:os.environ[k] for k in ("PATH","HOME","LANG","LC_ALL","PLAYWRIGHT_BROWSERS_PATH") if k in os.environ}
env.update(AVC_ATELIER_PYTHON=python,GITHUB_ACTIONS="true")
report={"board_sha256":hashlib.sha256(board.read_bytes()).hexdigest(),"host":platform.processor(),"node":subprocess.check_output([node,"--version"],text=True).strip(),"python":subprocess.check_output([python,"--version"],text=True).strip(),"ffmpeg":subprocess.check_output(["ffmpeg","-version"],text=True).splitlines()[0],"runs":[]}
for trial in range(1,4):
    target=out/f"trial-{trial}.mp4"
    start=time.monotonic()
    result=subprocess.run([node,str(web/"atelier/render-production.mjs"),str(board),str(target),assets,"cinema-720","--voice-only"],cwd=web,env=env,capture_output=True,text=True,timeout=480)
    (out/f"trial-{trial}.log").write_text(result.stdout)
    print(result.stdout,flush=True)
    row={"trial":trial,"exit_code":result.returncode,"wall_seconds":time.monotonic()-start}
    if result.returncode==0:
        assert not target.exists()
        files=Path(str(target)+".voice-check")
        row.update(json.loads((files/"report.json").read_text()))
        row["hashes"]={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(files.glob("production.*"))}
        row["voice_timeline"]="PASS"
        row["audio_preflight"]="PASS"
    report["runs"].append(row)
    (out/"voice-gate.json").write_text(json.dumps(report,indent=2))
report["all_pass"]=all(r["exit_code"]==0 for r in report["runs"])
if report["all_pass"]:
    report["distinct_hashes"]={name:len({r["hashes"][name] for r in report["runs"]}) for name in report["runs"][0]["hashes"]}
    report["duration_range_seconds"]=[min(r["frames"] for r in report["runs"])/30,max(r["frames"] for r in report["runs"])/30]
(out/"voice-gate.json").write_text(json.dumps(report,indent=2))
assert report["all_pass"],"Full synthesis gate failed; no long rendering"
