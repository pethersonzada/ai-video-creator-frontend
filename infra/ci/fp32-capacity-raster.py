"""Synthetic pinned CI only: compare memory-limited FP32 loading and a new software GL driver.
No production deploy, no provider traffic, no quantization or media profile changes."""
import csv,hashlib,json,os,re,statistics,subprocess,sys,time
from pathlib import Path
assert os.environ.get("GITHUB_ACTIONS")=="true"
board=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]).resolve()
out.mkdir(parents=True,exist_ok=True)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(board)=="49d382afbddfd190203e6ac8fb1610eae57dbaa05c55ce5944e33136385afe83"
atelier=Path(os.environ["AVC_TEST_RENDER_CHECKOUT"])
web=atelier/"web"
node=os.environ["AVC_TEST_RENDER_NODE"]
python=os.environ["AVC_TEST_RENDER_PYTHON"]
assets=os.environ["AVC_TEST_RENDER_ASSETS"]
env={k:os.environ[k] for k in ("PATH","HOME","LANG","LC_ALL","PLAYWRIGHT_BROWSERS_PATH","GITHUB_ACTIONS") if k in os.environ}
env["AVC_ATELIER_PYTHON"]=python
def sample(root):
    parents={}
    for p in Path("/proc").iterdir():
        if not p.name.isdigit():continue
        try:
            stat=(p/"stat").read_text().rsplit(")",1)[1].split()
            parents[int(p.name)]=int(stat[1])
        except (OSError,ValueError,IndexError):pass
    ids={root}
    while True:
        new=ids|{pid for pid,ppid in parents.items() if ppid in ids}
        if new==ids:break
        ids=new
    rss=pss=missing=0
    for pid in ids:
        try:
            data=Path(f"/proc/{pid}/smaps_rollup").read_text()
            rss+=int(re.search(r"^Rss:\s+(\d+)",data,re.M)[1])
            pss+=int(re.search(r"^Pss:\s+(\d+)",data,re.M)[1])
        except (OSError,TypeError,ValueError):missing+=1
    return len(ids),rss,pss,missing
def measure(name,cmd,overrides,timeout):
    start=time.monotonic()
    rows=[]
    with (out/f"{name}.log").open("w") as log:
        proc=subprocess.Popen(cmd,cwd=web,env={**env,**overrides},stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
        try:
            while proc.poll() is None:
                rows.append((round(time.monotonic()-start,3),*sample(proc.pid)))
                if time.monotonic()-start>timeout:raise TimeoutError(name)
                time.sleep(.2)
        except BaseException:
            import signal
            try:os.killpg(proc.pid,signal.SIGKILL)
            except ProcessLookupError:pass
            proc.wait()
            raise
    with (out/f"{name}-memory.csv").open("w") as f:
        writer=csv.writer(f);writer.writerow(["seconds","processes","rss_kib","pss_kib","missing"]);writer.writerows(rows)
    return {"name":name,"exit":proc.returncode,"wall_seconds":round(time.monotonic()-start,3),
            "peak_rss_kib":max((r[2] for r in rows),default=0),"peak_pss_kib":max((r[3] for r in rows),default=0),
            "samples":len(rows),"missing_samples":sum(r[4]>0 for r in rows)}
report={"board_sha256":sha(board),"model_sha256":sha(Path(assets)/"kokoro/onnx/model.onnx"),
        "oracle_vm_mib":1024,"oracle_api_memory_max_mib":256,"voice":[],"raster":[]}
def save():(out/"report.json").write_text(json.dumps(report,indent=2)+"\n")
save()
# Only these two source files are changed, on the disposable checkout. Default behavior remains intact.
audio=atelier/"atelier-tools/audio.py"
original=audio.read_text()
anchor='self.kokoro=session(graph.SerializeToString(),intra_threads=self.intra_threads)'
assert original.count(anchor)==1
patched=original.replace("import math\n","import math\nimport os\nimport sys\nimport tempfile\n")
patched=patched.replace('def session(file,*_args,intra_threads=2,**_kwargs):','def session(file,*_args,intra_threads=2,no_arena=False,**_kwargs):')
patched=patched.replace('options.inter_op_num_threads=1','options.inter_op_num_threads=1\n    if no_arena:options.enable_cpu_mem_arena=False')
old='''            graph=onnx.load(root/"onnx/model.onnx")
            name="/encoder/Gather_output_0"
            graph.graph.output.append(onnx.helper.make_tensor_value_info(name,onnx.TensorProto.INT64,["tokens"]))
            self.kokoro=session(graph.SerializeToString(),intra_threads=self.intra_threads)'''
new='''            mode=os.environ.get("AVC_KOKORO_MEMORY_MODE","baseline")
            if mode=="baseline":
                graph=onnx.load(root/"onnx/model.onnx")
                name="/encoder/Gather_output_0"
                graph.graph.output.append(onnx.helper.make_tensor_value_info(name,onnx.TensorProto.INT64,["tokens"]))
                self.kokoro=session(graph.SerializeToString(),intra_threads=self.intra_threads)
            else:
                if mode not in ("file","file-no-arena"):raise ValueError("unknown memory experiment")
                with tempfile.TemporaryDirectory(prefix="avc-aligned-") as tmp:
                    model=Path(tmp)/"aligned.onnx"
                    subprocess.run([sys.executable,str(DIR/"prepare-aligned-fp32.py"),str(root/"onnx/model.onnx"),str(model)],check=True)
                    self.kokoro=session(model,intra_threads=self.intra_threads,no_arena=mode=="file-no-arena")'''
assert old in patched
audio.write_text(patched.replace(old,new))
(atelier/"atelier-tools/prepare-aligned-fp32.py").write_text("""import sys
import onnx
graph=onnx.load(sys.argv[1])
name="/encoder/Gather_output_0"
graph.graph.output.append(onnx.helper.make_tensor_value_info(name,onnx.TensorProto.INT64,["tokens"]))
onnx.save_model(graph,sys.argv[2])
""")
baseline=None
for name in ("baseline","file","file-no-arena"):
    target=out/f"{name}.mp4"
    row=measure(name,[node,str(web/"atelier/render-production.mjs"),str(board),str(target),assets,"cinema-720","--voice-only"],
        {"AVC_KOKORO_MEMORY_MODE":name},480)
    if row["exit"]==0:
        evidence=Path(str(target)+".voice-check")
        row["contract"]=json.loads((evidence/"report.json").read_text())
        row["hashes"]={p.name:sha(p) for p in sorted(evidence.glob("production.*"))}
        if baseline is None and name=="baseline":baseline=row
        row["exact_baseline"]=baseline is not None and row["hashes"]==baseline["hashes"]
        row["capacity_only"]=row["peak_pss_kib"]<1024*1024 and row["peak_rss_kib"]<1024*1024
        row["voice_contract_pass"]=row["contract"]["frames"]==1049 and row["contract"]["captions"]==8
    report["voice"].append(row);save()
assert baseline is not None and baseline["voice_contract_pass"]
# Raster experiment: unchanged plan, dimensions, antialiasing, shadow maps, WebP and timeline.
# Alternate software GL path, not another previously discarded transfer/single-pass experiment.
render=web/"atelier/render.mjs"
src=render.read_text()
anchor="const browser=await chromium.launch({executablePath:process.env.CINEMA_CHROMIUM,args});"
assert src.count(anchor)==1
render.write_text(src.replace(anchor,'''const mesa=process.env.AVC_RASTER_DRIVER==='mesa';
const browser=await chromium.launch({executablePath:process.env.CINEMA_CHROMIUM,headless:false,
  args:mesa?['--use-gl=angle','--use-angle=gl','--disable-dev-shm-usage']:args});'''))
plan=out/"baseline.mp4.voice-check/production.json"
for name,driver in (("swiftshader-a","swiftshader"),("mesa","mesa"),("swiftshader-b","swiftshader")):
    dest=out/name;dest.mkdir()
    row=measure(name,["xvfb-run","-a",node,str(render),str(plan),"--stills"],{
        "ATELIER_OUTPUT":str(dest),"ATELIER_MODE":"hybrid","ATELIER_WIDTH":"720","ATELIER_ECONOMY":"0",
        "ATELIER_BACKEND":"webgl","ATELIER_GPU":"0","ATELIER_MEASURE_GPU":"0","AVC_RASTER_DRIVER":driver,
        "LIBGL_ALWAYS_SOFTWARE":"1"},240)
    if row["exit"]==0:
        metrics=json.loads(next(dest.glob("*-stills-metrics.json")).read_text())
        row["metrics"]={k:metrics[k] for k in ("identification","frames","width","height","elapsedMs","readbackAndWebpMedianMs","callsMax","trianglesMax")}
        row["hashes"]={p.name:sha(p) for p in sorted(dest.glob("*.webp"))}
    report["raster"].append(row);save()
a,m,b=report["raster"]
if all(x["exit"]==0 for x in (a,m,b)):
    renderer=str(m["metrics"]["identification"]).lower()
    report["raster_candidate"]={"actual_llvmpipe":"llvmpipe" in renderer and "swiftshader" not in renderer,
        "exact_frames":a["hashes"]==m["hashes"]==b["hashes"],
        "ratio_to_fastest_baseline":m["metrics"]["elapsedMs"]/min(a["metrics"]["elapsedMs"],b["metrics"]["elapsedMs"])}
report["classification"]="diagnostic only; sampled tree memory, no cgroup or Oracle acceptance; no candidate adoption"
save()
# Report failures as diagnostic rejection rather than falsely qualifying a candidate.
assert all(r.get("voice_contract_pass") and r.get("exact_baseline") for r in report["voice"]), "Memory candidate not equivalent; inspect report"
