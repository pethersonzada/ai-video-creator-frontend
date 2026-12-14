"""Synthetic-only targeted third-shot diagnostic. No render, no model or asset substitution."""
import hashlib,json,os,subprocess,sys,time,platform
from pathlib import Path
import numpy as np
import onnxruntime as ort
assert os.environ.get("GITHUB_ACTIONS")=="true"
root=Path(os.environ["AVC_TEST_RENDER_CHECKOUT"])
sys.path.insert(0,str(root/"atelier-tools"))
import audio
from audio_errors import AudioFailure
board,out=map(lambda p:Path(p).resolve(),sys.argv[1:])
assert hashlib.sha256(board.read_bytes()).hexdigest()=="49d382afbddfd190203e6ac8fb1610eae57dbaa05c55ce5944e33136385afe83"
out.mkdir(mode=0o700,parents=True,exist_ok=True)
plan=out/"production.json"
subprocess.run(["node","--input-type=module","-e",'import fs from "node:fs";import {atelierFromProduction} from "./atelier/production.js";fs.writeFileSync(process.argv[2],JSON.stringify(atelierFromProduction(JSON.parse(fs.readFileSync(process.argv[1],"utf8")))))',str(board),str(plan)],cwd=root/"web",check=True)
shots=json.loads(plan.read_text())["shots"]
assets=Path(os.environ["AVC_TEST_RENDER_ASSETS"])
configs=["all","extended","basic","disabled","no_prepack","deterministic","no_arena"]
report={"ort":ort.__version__,"numpy":np.__version__,"build":ort.get_build_info(),"cpu":platform.processor(),"runs":[]}
def save():
    (out/"diagnostic.json").write_text(json.dumps(report,indent=2))
class MeasuredSession:
    def __init__(self,wrapped,records):self.wrapped=wrapped;self.records=records
    def run(self,*args,**kwargs):
        now=time.monotonic()
        wave,dur=self.wrapped.run(*args,**kwargs)
        a=np.asarray(wave);d=np.asarray(dur)
        self.records.append({"samples":int(a.size),"nan":int(np.isnan(a).sum()),"inf":int(np.isinf(a).sum()),"finite":bool(a.size and np.isfinite(a).all()),"wave_sha256":hashlib.sha256(a.tobytes()).hexdigest(),"dur_sha256":hashlib.sha256(d.tobytes()).hexdigest(),"duration_count":int(d.size),"duration_finite":bool(np.isfinite(d).all()),"infer_seconds":time.monotonic()-now})
        return wave,dur
def run(config,sequence,round_index):
    raw=[];accepted=[]
    def session(file,*args,**kwargs):
        o=ort.SessionOptions();o.intra_op_num_threads=2;o.inter_op_num_threads=1
        o.graph_optimization_level={"extended":ort.GraphOptimizationLevel.ORT_ENABLE_EXTENDED,"basic":ort.GraphOptimizationLevel.ORT_ENABLE_BASIC,"disabled":ort.GraphOptimizationLevel.ORT_DISABLE_ALL}.get(config,ort.GraphOptimizationLevel.ORT_ENABLE_ALL)
        if config=="no_prepack":o.add_session_config_entry("session.disable_prepacking","1")
        if config=="deterministic":o.use_deterministic_compute=True
        if config=="no_arena":o.enable_cpu_mem_arena=False;o.enable_mem_pattern=False
        return MeasuredSession(ort.InferenceSession(file if isinstance(file,bytes) else str(file),sess_options=o,providers=["CPUExecutionProvider"]),raw)
    audio.session=session;voices=audio.Voices(assets)
    row={"config":config,"sequence":sequence,"round":round_index,"shots":accepted,"raw":raw}
    for i in sequence:
        s=shots[i];caption=s["caption"];speaker=s.get("speaker","narrator")
        try:
            pcm,hz,mouth=voices.infer(s.get("spoken") or caption,s.get("pace") or (.98 if speaker=="narrator" else .96),s.get("voiceId") or audio.SPEAKERS.get(speaker,"pm_santa"))
            norm,level=audio.loudnorm(audio.resample(pcm,hz),lufs=-19,peak=.64)
            assert level is not None and np.isfinite(norm).all()
            accepted.append({"shot":i,"status":"PASS","normalized_sha256":hashlib.sha256(norm.tobytes()).hexdigest(),"mouth_steps":len(mouth),"level":level})
        except AudioFailure as e:
            accepted.append({"shot":i,"status":"FAIL","code":e.code,"kind":e.kind})
            break
        except Exception as e:
            accepted.append({"shot":i,"status":"FAIL","kind":type(e).__name__})
            break
    report["runs"].append(row);save()
    print(json.dumps(row),flush=True)
# Same runner, alternate configuration order. Target isolated and after two prior successful shots.
for round_index,order in enumerate((configs,list(reversed(configs))),1):
    for config in order:run(config,[2] if round_index==1 else [0,1,2],round_index)
report["eligible"]=[c for c in configs if all(r["shots"] and r["shots"][-1]["shot"]==2 and r["shots"][-1]["status"]=="PASS" for r in report["runs"] if r["config"]==c)]
save()
print("eligible="+",".join(report["eligible"]),flush=True)
