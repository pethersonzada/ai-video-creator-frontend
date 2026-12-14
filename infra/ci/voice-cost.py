"""Exact synthetic narration, CPU-only ONNX thread and warm model benchmark."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import resource
import onnxruntime as ort

assert os.environ.get("GITHUB_ACTIONS")=="true"
atelier=Path(os.environ["AVC_TEST_RENDER_CHECKOUT"])
sys.path.insert(0,str(atelier/"atelier-tools"))
import audio

board, output=map(Path,sys.argv[1:])
output.mkdir(parents=True,exist_ok=True)
assert hashlib.sha256(board.read_bytes()).hexdigest()=="49d382afbddfd190203e6ac8fb1610eae57dbaa05c55ce5944e33136385afe83"
plan=output/"production.json"
subprocess.run(["node","--input-type=module","-e",'import fs from "node:fs";import {atelierFromProduction} from "./atelier/production.js";fs.writeFileSync(process.argv[2],JSON.stringify(atelierFromProduction(JSON.parse(fs.readFileSync(process.argv[1],"utf8")))))',str(board.resolve()),str(plan.resolve())],cwd=atelier/"web",check=True)
assets=Path(os.environ["AVC_TEST_RENDER_ASSETS"])
expected={
 "onnx/model_quantized.onnx":"fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478",
 "tokenizer.json":"77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34",
 "voices/pf_dora.bin":"3da7b5b2d91847ebf5646f57631af6ececae3c29a89cd300f06edf9aa6cfe9ee",
 "voices/pm_alex.bin":"0175c753f59c54e7fd5a995bedef0c5ff2fb67e0043dd3dcb2ae74ec2acbeb2a",
 "voices/pm_santa.bin":"8b012db3185778afe2e45a62cbad69db73021774fe68dda634bcc748a982eede"}
for file,sha in expected.items():assert hashlib.sha256((assets/"kokoro"/file).read_bytes()).hexdigest()==sha
report={"board_sha256":hashlib.sha256(board.read_bytes()).hexdigest(),"onnxruntime":ort.__version__,"cases":[]}
baseline=None
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def trial(threads,round,warm=False):
    global baseline
    loads=[]
    def create_session(file,*args,**kwargs):
        options=ort.SessionOptions()
        options.intra_op_num_threads=threads
        options.inter_op_num_threads=1
        before=time.monotonic()
        session=ort.InferenceSession(file if isinstance(file,bytes) else str(file),sess_options=options,providers=["CPUExecutionProvider"])
        loads.append(time.monotonic()-before)
        return session
    audio.session=create_session
    voices=audio.Voices(assets)
    for temperature in ("cold","warm") if warm else ("cold",):
        loads.clear()
        dest=output/f"t{threads}-r{round}-{temperature}"
        started=time.monotonic();audio.film(voices,plan,dest);elapsed=time.monotonic()-started
        files={ext:sha(dest/f"production.{ext}") for ext in ("wav","srt","json","voice.json")}
        if baseline is None:baseline=files
        row={"threads":threads,"round":round,"temperature":temperature,"seconds":elapsed,"session_load_seconds":sum(loads),"session_loads":len(loads),"max_process_rss_kib":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,"hashes":files,"identical":files==baseline}
        report["cases"].append(row)
        (output/"voice-cost.json").write_text(json.dumps(report,indent=2))
        print(json.dumps(row),flush=True)
for threads,round,warm in [(2,0,True),(1,0,False),(4,0,False),(4,1,False),(1,1,False),(2,1,False)]:
    trial(threads,round,warm)
