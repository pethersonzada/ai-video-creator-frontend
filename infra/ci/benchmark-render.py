"""Replay a verified synthetic CI storyboard with real Kokoro, Atelier and media validation."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys
import time

assert os.environ.get("GITHUB_ACTIONS")=="true"
sys.path.insert(0,os.environ["AVC_BACKEND_CHECKOUT"])
from atelier_renderer import AtelierRenderer
from render_worker import Ledger
from cinema_direction import DirectionBoard

board_path, profile, output_dir=sys.argv[1:]
assert profile in ("cinema-720","economy-720","cinema-1080")
out=Path(output_dir)
out.mkdir(parents=True,exist_ok=True)
raw=Path(board_path).read_bytes()
board=DirectionBoard.model_validate_json(raw).model_dump(exclude_none=True)
root=Path(os.environ["RUNNER_TEMP"])/("bench-"+out.name)
root.mkdir(mode=0o700)
ledger=Ledger(root)
task=ledger.submit("synthetic-benchmark",board,profile)
renderer=AtelierRenderer(os.environ["AVC_TEST_RENDER_CHECKOUT"],os.environ["AVC_TEST_RENDER_ASSETS"],os.environ["AVC_TEST_RENDER_PYTHON"],os.environ["AVC_TEST_RENDER_NODE"])
started=time.monotonic()
state=ledger.run_one(renderer)
elapsed=time.monotonic()-started
status=ledger.get("synthetic-benchmark",task["id"])
summary={"board_sha256":hashlib.sha256(raw).hexdigest(),"profile":profile,"elapsed_seconds":elapsed,"state":state,"frames":status["frames"],"total":status["total"],"error":status["error"],"bytes":status["bytes"],"digest":status["digest"]}
if state=="completed":
    with ledger.open_result("synthetic-benchmark",task["id"]) as source, (out/"candidate.mp4").open("wb") as target:
        shutil.copyfileobj(source,target)
    with ledger.open_result("synthetic-benchmark",task["id"],"srt") as source, (out/"candidate.srt").open("wb") as target:
        shutil.copyfileobj(source,target)
    summary["wall_ms_per_frame"]=elapsed*1000/status["total"]
(out/"summary.json").write_text(json.dumps(summary,indent=2))
print(json.dumps(summary),flush=True)
if state!="completed":raise SystemExit(1)
