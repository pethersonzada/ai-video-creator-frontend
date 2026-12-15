"""One bounded, private, noncommercial ML experiment: aligned FP32 CUDA speech and AV synchronization.
No server, external job queue, user themes, secrets, or monetizable output.
"""
import os,sys,json,hashlib,shutil,subprocess,tempfile,time
from pathlib import Path
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

OUT=Path("/kaggle/working/avc-fp32-research")
OUT.mkdir(parents=True,exist_ok=True)
ROOT=Path(tempfile.mkdtemp(prefix="avc-research-"))
FRONT="65bb2fa2c3accd7a96c0f4854213847f11c849b5"
BACK="a5887a32ddb1c814aef01d8be9a1c5d8526c2893"
BOARD_HASH="49d382afbddfd190203e6ac8fb1610eae57dbaa05c55ce5944e33136385afe83"
report={"scope":"private_noncommercial_synthetic_ml_alignment_research","status":"FAIL","production_enabled":False,"front":FRONT,"backend":BACK,"phase":"setup"}
def save():
    (OUT/"research.json").write_text(json.dumps(report,indent=2))
def stage(name):
    report["phase"]=name;save()
def run(args, name, timeout=180, cwd=None, env=None):
    with (OUT/(name+".log")).open("w") as log:
        subprocess.run([str(x) for x in args],cwd=cwd,env=env,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=timeout)
def sha(p):
    with p.open("rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()
def checkout(repo,sha_,dest):
    dest.mkdir()
    run(["git","init","-q",dest],dest.name+"-init")
    run(["git","-C",dest,"fetch","--quiet","--depth=1","https://github.com/pethersonzada/"+repo+".git",sha_],dest.name+"-fetch")
    run(["git","-C",dest,"checkout","--quiet","--detach","FETCH_HEAD"],dest.name+"-checkout")
    assert subprocess.check_output(["git","-C",dest,"rev-parse","HEAD"],text=True).strip()==sha_
try:
    inventory=subprocess.check_output(["nvidia-smi","--query-gpu=index,name,memory.total","--format=csv,noheader"],text=True).strip().splitlines()
    report["devices"]=inventory;save()
    assert len(inventory)>=2 and all("T4" in x for x in inventory[:2]),"requested two T4s unavailable"
    # The submission embeds exactly the archived synthetic storyboard; no owner data.
    board=ROOT/"board.json"
    board.write_bytes(__import__("base64").b64decode(BOARD_B64))
    assert sha(board)==BOARD_HASH
    front=ROOT/"front";backend=ROOT/"backend"
    checkout("ai-video-creator-frontend",FRONT,front)
    checkout("ai-video-creator-backend",BACK,backend)
    # Separate virtual env; GPU wheel, FP32 weights, no quantization or automatic paid services.
    venv=ROOT/"venv"
    run([sys.executable,"-m","venv",venv],"venv")
    py=venv/"bin/python"
    run([py,"-m","pip","install","--only-binary=:all:","onnxruntime-gpu==1.23.2","onnx==1.19.1","numpy==2.2.6","scipy==1.15.3","pydantic>=2,<3","nvidia-cublas-cu12","nvidia-cudnn-cu12","nvidia-cufft-cu12","nvidia-curand-cu12","nvidia-cuda-runtime-cu12","nvidia-cuda-nvrtc-cu12","nvidia-nvjitlink-cu12"],"python-deps",300)
    web=front/"web"
    run(["npm","ci","--no-audit","--no-fund"],"npm",180,web)
    run(["npm","install","--no-save","--package-lock=false","--no-audit","--no-fund","playwright@1.56.1"],"playwright",180,web)
    env=os.environ.copy()
    env["PLAYWRIGHT_BROWSERS_PATH"]=str(ROOT/"browsers")
    run(["npx","playwright","install","chromium"],"chromium",180,web,env)
    # Fail rather than silently substituting a renderer or model. Use the existing software WebGL quality profile.
    for exe in ("node","ffmpeg","ffprobe"):
        assert shutil.which(exe),exe+" unavailable"
    libs=list(venv.glob("lib/python*/site-packages/nvidia/*/lib"))
    env["LD_LIBRARY_PATH"]=os.pathsep.join([str(x) for x in libs]+[env.get("LD_LIBRARY_PATH","")])
    assets=ROOT/"assets";model=assets/"kokoro"
    hashes={"onnx/model.onnx":"8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb","tokenizer.json":"77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34","voices/pf_dora.bin":"3da7b5b2d91847ebf5646f57631af6ececae3c29a89cd300f06edf9aa6cfe9ee","voices/pm_alex.bin":"0175c753f59c54e7fd5a995bedef0c5ff2fb67e0043dd3dcb2ae74ec2acbeb2a","voices/pm_santa.bin":"8b012db3185778afe2e45a62cbad69db73021774fe68dda634bcc748a982eede"}
    for name,digest in hashes.items():
        path=model/name;path.parent.mkdir(parents=True,exist_ok=True)
        run(["curl","-fLsS","--retry","1","--max-time","180","https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/"+name,"-o",path],"asset-"+path.name,200)
        assert sha(path)==digest
    # Research-only provider selection: preserve the file-backed aligned graph and every original validation.
    audio=front/"atelier-tools/audio.py"
    old='return ort.InferenceSession(file if isinstance(file,bytes) else str(file),sess_options=options,providers=["CPUExecutionProvider"])'
    text=audio.read_text()
    assert text.count(old)==1
    replacement='''import atexit, os, secrets
    assert "CUDAExecutionProvider" in ort.get_available_providers()
    device=int(os.environ["AVC_RESEARCH_DEVICE"])
    options.enable_profiling=True
    options.profile_file_prefix=str(Path(os.environ["AVC_RESEARCH_TRACE"])/("ort-"+secrets.token_hex(4)))
    result=ort.InferenceSession(str(file),sess_options=options,providers=[("CUDAExecutionProvider",{"device_id":device,"use_tf32":0}),"CPUExecutionProvider"])
    assert result.get_providers()[0]=="CUDAExecutionProvider"
    atexit.register(result.end_profiling)
    return result'''
    audio.write_text(text.replace(old,replacement))
    entry=web/"atelier/render-production.mjs"
    source=entry.read_text()
    anchor="  mark('voice_done',voiceStart);"
    assert source.count(anchor)==1
    # Copy intermediate numeric evidence, not production code or credentials.
    entry.write_text(source.replace(anchor,anchor+'''
  const research=process.env.AVC_RESEARCH_EVIDENCE;
  if(!research)throw Error('Missing research evidence directory');
  for(const name of ['production.json','production.voice.json','production.wav','production.srt','production.m4a'])
    await fs.copyFile(path.join(timed,name),path.join(research,name));
  await fs.copyFile(initial,path.join(research,'initial.json'));
  await fs.writeFile(path.join(research,'audio-report.json'),JSON.stringify(audioReport));
'''))
    trace0=ROOT/"trace0";trace1=ROOT/"trace1";trace0.mkdir();trace1.mkdir()
    ev0=ROOT/"gpu0";ev1=ROOT/"gpu1";ev0.mkdir();ev1.mkdir()
    # Full video render on existing profile, CUDA speech on T4 #0.
    env.update(AVC_ATELIER_PYTHON=str(py),AVC_RESEARCH_DEVICE="0",AVC_RESEARCH_TRACE=str(trace0),AVC_RESEARCH_EVIDENCE=str(ev0))
    stage("cuda_fp32_and_full_render")
    started=time.monotonic()
    mp4=OUT/"experimental.mp4"
    run(["node",entry,board,mp4,assets,"cinema-720"],"render",1200,web,env)
    report["full_render_seconds"]=time.monotonic()-started
    srt=mp4.with_suffix(".srt")
    assert srt.is_file() and mp4.is_file()
    # Second allocated T4 checks the aligned inference on the same plan independently.
    # This is not a second film, throughput benchmark, or repeated unaligned GPU probe.
    stage("independent_cuda_alignment")
    env1={**env,"AVC_RESEARCH_DEVICE":"1","AVC_RESEARCH_TRACE":str(trace1)}
    run([py,audio,"--assets",assets,"--out",ev1,ev0/"initial.json"],"cuda-device1-alignment",180,web,env1)
    def providers(directory):
        counts=Counter()
        for p in directory.glob("*.json"):
            for event in json.loads(p.read_text()):
                if event.get("cat")=="Node":counts[event.get("args",{}).get("provider","unknown")]+=1
        assert counts["CUDAExecutionProvider"]>0
        return dict(counts)
    report["cuda_events"]={"gpu0":providers(trace0),"gpu1":providers(trace1)}
    # Both CUDA runs must preserve the same speech timing, visemes and caption boundaries.
    for name in ("production.json","production.voice.json","production.srt"):
        # audio.py uses the source filename as output stem on GPU1.
        other=ev1/name.replace("production","initial")
        assert other.read_bytes()==(ev0/name).read_bytes(),name+" changed across T4s"
    compare=ROOT/"compare.py"
    compare.write_text("""import sys,json,wave,numpy as np
from pathlib import Path
def read(p):
    with wave.open(p,'rb') as w:return w.getparams(),np.frombuffer(w.readframes(w.getnframes()),dtype='<i2').astype(np.float64)
a,x=read(sys.argv[1]);b,y=read(sys.argv[2]);assert a==b and len(x)==len(y) and np.isfinite(x).all() and np.isfinite(y).all()
corr=float(np.corrcoef(x,y)[0,1]);assert np.isfinite(corr) and corr>=.9995
Path(sys.argv[3]).write_text(json.dumps({'correlation':corr,'identical_pcm':bool(np.array_equal(x,y)),'sample_frames':a.nframes}))
""")
    run([py,compare,ev0/"production.wav",ev1/"initial.wav",OUT/"cuda-consistency.json"],"cuda-consistency")
    stage("independent_media_validation")
    verify=ROOT/"verify.py"
    verify.write_text("""import sys,json
from pathlib import Path
sys.path.insert(0,sys.argv[1])
from render_media import verify_media
movie=Path(sys.argv[2]);out=Path(sys.argv[3])
from subprocess import check_output
meta=json.loads(check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(movie)]))
v=next(x for x in meta['streams'] if x['codec_type']=='video')
frames=int(v['nb_read_frames'])
assert 0<frames<=2700
result=verify_media(movie,'cinema-720',frames,8)
out.write_text(json.dumps(result,indent=2))
""")
    run([py,verify,backend,mp4,OUT/"media-validation.json"],"verify")
    validation=json.loads((OUT/"media-validation.json").read_text())
    assert validation["decoded"] is True
    for name in ("audio-report.json","production.voice.json","production.json"):
        shutil.copyfile(ev0/name,OUT/name)
    run(["ffmpeg","-v","error","-i",mp4,"-vf","fps=1/3,scale=180:320,tile=4x4","-frames:v","1","-y",OUT/"contact-sheet.png"],"contact-sheet")
    report.update(status="PASS",phase="completed",mp4_sha256=sha(mp4),srt_sha256=sha(srt),frames=validation["frames"],duration=validation["frames"]/30,renderer="software WebGL unchanged; CUDA T4 speech only")
    save()
except Exception as e:
    report.update(status="FAIL",error_type=type(e).__name__,error=str(e)[:300]);save()
    raise
finally:
    shutil.rmtree(ROOT,ignore_errors=True)
