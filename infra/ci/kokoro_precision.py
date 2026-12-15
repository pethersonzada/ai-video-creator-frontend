"""Experimental same-model comparison, synthetic storyboard only; never a renderer replacement."""
import argparse,collections,hashlib,json,os,platform,resource,subprocess,sys,time
from pathlib import Path
import numpy as np
import onnx
import onnxruntime as ort
assert os.environ.get("GITHUB_ACTIONS")=="true"
root=Path(os.environ["AVC_TEST_RENDER_CHECKOUT"])
sys.path.insert(0,str(root/"atelier-tools"))
import audio
from audio_preflight import prepare
from audio_timeline import check
from audio_errors import AudioFailure
ASSETS=Path(os.environ["AVC_TEST_RENDER_ASSETS"])
MODELS={"quantized":("model_quantized.onnx","fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478"),"fp32":("model.onnx","8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb")}
def sha(p):
    with p.open("rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()
def model(name):
    fn,digest=MODELS[name];p=ASSETS/"kokoro/onnx"/fn
    assert sha(p)==digest
    g=onnx.load(p)
    g.graph.output.append(onnx.helper.make_tensor_value_info("/encoder/Gather_output_0",onnx.TensorProto.INT64,["tokens"]))
    return g
def options(config="all",optimized=None,profile=None):
    o=ort.SessionOptions();o.intra_op_num_threads=2;o.inter_op_num_threads=1
    o.graph_optimization_level={"all":ort.GraphOptimizationLevel.ORT_ENABLE_ALL,"extended":ort.GraphOptimizationLevel.ORT_ENABLE_EXTENDED,"basic":ort.GraphOptimizationLevel.ORT_ENABLE_BASIC,"disabled":ort.GraphOptimizationLevel.ORT_DISABLE_ALL}.get(config,ort.GraphOptimizationLevel.ORT_ENABLE_ALL)
    if config=="no_prepack":o.add_session_config_entry("session.disable_prepacking","1")
    if config=="deterministic":o.use_deterministic_compute=True
    if config=="no_arena":o.enable_cpu_mem_arena=False;o.enable_mem_pattern=False
    if optimized:o.optimized_model_filepath=str(optimized)
    if profile:o.enable_profiling=True;o.profile_file_prefix=str(profile)
    return o
def stats(a):
    a=np.asarray(a)
    return {"shape":list(a.shape),"dtype":str(a.dtype),"count":int(a.size),"nan":int(np.isnan(a).sum()),"inf":int(np.isinf(a).sum()),"finite":bool(a.size and np.isfinite(a).all())}
def inputs(shot,model_name):
    v=json.loads((ASSETS/"kokoro/tokenizer.json").read_text())["model"]["vocab"]
    text=shot.get("spoken") or shot["caption"]
    phones=audio.phonemes(text)["phonemes"]
    tokens=["$",*(p for p in phones if p in v and p!="$"),"$"]
    speaker=shot.get("speaker","narrator")
    voice=shot.get("voiceId") or audio.SPEAKERS.get(speaker,"pm_santa")
    style=np.fromfile(ASSETS/"kokoro/voices"/(voice+".bin"),dtype=np.float32).reshape(-1,256)[len(tokens)-2:len(tokens)-1]
    return {"input_ids":np.array([[v[t] for t in tokens]],np.int64),"style":style,"speed":np.array([shot.get("pace") or (.98 if speaker=="narrator" else .96)],np.float32)}
def trace(g,feed,out):
    """Walk backward from bad waveform through its immediate producer inputs.
    Prefer the saved optimized graph. Added outputs may change execution; report that explicitly."""
    try:g=onnx.shape_inference.infer_shapes(g,strict_mode=False)
    except Exception:pass
    types={v.name:v for v in list(g.graph.input)+list(g.graph.value_info)+list(g.graph.output) if v.type.HasField("tensor_type") and v.type.tensor_type.elem_type}
    for t in g.graph.initializer:
        types[t.name]=onnx.helper.make_tensor_value_info(t.name,t.data_type,list(t.dims))
    producers={v:n for n in g.graph.node for v in n.output if v}
    original=[v.name for v in g.graph.output]
    data={"probes":[],"frontier":[],"untyped":[],"instrumentation_changed_result":False}
    # Probe direct ancestors only; avoid materializing every activation.
    seen=set();queue=[original[0]]
    for _ in range(40):
        if not queue:break
        name=queue.pop(0)
        if name in seen or name not in producers:continue
        seen.add(name);n=producers[name]
        ins=[x for x in n.input if x and x in types and x in producers]
        unknown=[x for x in n.input if x and x in producers and x not in types]
        data["untyped"].extend(unknown)
        import copy
        m=copy.deepcopy(g)
        for x in ins:
            if x not in original:m.graph.output.append(types[x])
        try:
            sess=ort.InferenceSession(m.SerializeToString(),sess_options=options("disabled"),providers=["CPUExecutionProvider"])
            values=sess.run(None,feed)
            result=dict(zip([v.name for v in sess.get_outputs()],values))
            if stats(result[original[0]])["finite"]:
                data["instrumentation_changed_result"]=True;break
            bad=[x for x in ins if not stats(result[x])["finite"]]
            data["probes"].append({"node":n.name,"op":n.op_type,"domain":n.domain,"output":name,"inputs":{x:stats(result[x]) for x in ins},"bad":bad})
            if not bad and not unknown:data["frontier"].append({"node":n.name,"op":n.op_type,"domain":n.domain,"output":name})
            queue.extend(bad)
            del sess,values,result,m
        except Exception as e:
            data["probe_error"]=type(e).__name__;break
        (out/"tensor-trace.json").write_text(json.dumps(data,indent=2))
    (out/"tensor-trace.json").write_text(json.dumps(data,indent=2))
def targeted(plan,out):
    shot=json.loads(plan.read_text())["shots"][2]
    results=[]
    for name in ("quantized","fp32"):
        g=model(name)
        configs=("all","extended","basic","disabled","no_prepack","deterministic","no_arena") if name=="quantized" else ("all","disabled")
        for cfg in configs:
            start=time.monotonic()
            optimized=out/"optimized.onnx" if cfg=="all" and name=="quantized" else None
            sess=ort.InferenceSession(g.SerializeToString(),sess_options=options(cfg,optimized,out/f"profile-{name}-{cfg}"),providers=["CPUExecutionProvider"])
            feed=inputs(shot,name)
            wav,dur=sess.run(None,feed)
            profile=Path(sess.end_profiling());events=json.loads(profile.read_text());profile.unlink()
            ops=collections.Counter((e.get("args",{}).get("op_name",""),e.get("args",{}).get("provider","")) for e in events if e.get("cat")=="Node")
            row={"model":name,"config":cfg,"wave":stats(wav),"duration":stats(dur),"samples":int(wav.size),"aligned":bool(dur.ndim==1 and np.isfinite(dur).all() and int(dur.sum())*600==wav.size),"seconds":time.monotonic()-start,"graph_ops":dict(collections.Counter(n.op_type for n in g.graph.node)),"profile_ops":[[a,b,c] for (a,b),c in ops.items()]}
            results.append(row)
            (out/"targeted.json").write_text(json.dumps(results,indent=2))
            print(json.dumps({k:v for k,v in row.items() if k not in ("graph_ops","profile_ops")}),flush=True)
            del sess
            if optimized and not row["wave"]["finite"]:
                trace(onnx.load(optimized),feed,out)
            if optimized:optimized.unlink(missing_ok=True)
def full(plan,out,name):
    g=model(name)
    def session(file,*args,**kwargs):
        # Both variants use exact same original code, voices, phonemes and synthesis settings.
        return ort.InferenceSession(g.SerializeToString(),sess_options=options(),providers=["CPUExecutionProvider"])
    audio.session=session
    out.mkdir(parents=True,exist_ok=True)
    started=time.monotonic();report={"model":name,"model_sha256":MODELS[name][1]}
    try:
        audio.film(audio.Voices(ASSETS),plan,out)
        timed=out/"production.json"
        frames=sum(round(s["seconds"]*30) for s in json.loads(timed.read_text())["shots"])
        check(plan,timed,frames)
        report.update(prepare(out/"production.wav",out/"production.m4a",frames))
        report.update(status="PASS",frames=frames,duration_seconds=frames/30,hashes={p.name:sha(p) for p in out.glob("production.*")})
    except AudioFailure as e:report.update(status="FAIL",code=e.code,kind=e.kind,shot=e.shot,attempt=e.attempt)
    except Exception as e:report.update(status="FAIL",kind=type(e).__name__)
    report.update(wall_seconds=time.monotonic()-started,peak_rss_mib=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024)
    (out/"report.json").write_text(json.dumps(report,indent=2));print(json.dumps(report),flush=True)
if __name__=="__main__":
    mode,plan,out,*args=sys.argv[1:];plan=Path(plan);out=Path(out);out.mkdir(parents=True,exist_ok=True)
    if mode=="target":targeted(plan,out)
    else:full(plan,out,args[0])
