"""Run an actual persistent worker with API/DB live in the same constrained cgroup."""
import hashlib,json,os,sys,time,urllib.request,ssl
from pathlib import Path
import psycopg
sys.path.insert(0,os.environ["AVC_BACKEND_CHECKOUT"])
from render_worker import Ledger
from cinema_direction import DirectionBoard
board,out=map(Path,sys.argv[1:])
assert hashlib.sha256(board.read_bytes()).hexdigest()=="49d382afbddfd190203e6ac8fb1610eae57dbaa05c55ce5944e33136385afe83"
root=Path(os.environ["AVC_RENDER_ROOT"])
ledger=Ledger(root)
owner="synthetic-capacity"
task=ledger.submit(owner,DirectionBoard.model_validate_json(board.read_bytes()).model_dump(exclude_none=True),"cinema-720")
ctx=ssl.create_default_context(cafile=os.environ["CI_TLS_CERT"])
started=time.monotonic()
report={"state":"running","health_checks":0,"elapsed_seconds":0,"capacity_gate":"FAIL"}
while time.monotonic()-started<1800:
    status=ledger.get(owner,task["id"])
    report.update(state=status["state"],error=status["error"],frames=status["frames"],phase=status.get("phase"),processed=status.get("processedFrames"),planned=status.get("plannedFrames"),elapsed_seconds=time.monotonic()-started)
    (out/"result.json").write_text(json.dumps(report,indent=2))
    with urllib.request.urlopen("https://127.0.0.1:8443/ready",context=ctx,timeout=10) as r:assert r.status==200
    with psycopg.connect(os.environ["DATABASE_URL"],connect_timeout=5) as db:assert db.execute("SELECT 1").fetchone()==(1,)
    report["health_checks"]+=1
    if status["state"] not in ("queued","running","cancel_requested"):break
    time.sleep(2)
if report["state"]=="completed":
    with ledger.open_result(owner,task["id"]) as src, (out/"candidate.mp4").open("wb") as dst:
        import shutil
        shutil.copyfileobj(src,dst)
    assert report["frames"]==1049
    assert hashlib.sha256((out/"candidate.mp4").read_bytes()).hexdigest()==status["digest"]
    report["capacity_gate"]="MEDIA_COMPLETED"
    report["performance"]="PASS" if report["elapsed_seconds"]<=360 else "FAIL"
(out/"result.json").write_text(json.dumps(report,indent=2))
assert report["state"]=="completed"
