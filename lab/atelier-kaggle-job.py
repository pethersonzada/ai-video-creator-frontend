"""Private and bounded renderer probes. Model discovery alone is not a pass."""
import functools
import http.server
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT=Path(tempfile.mkdtemp(prefix="atelier-gpu-"))
OUTPUT=Path("/kaggle/working/atelier-gpu")
OUTPUT.mkdir(parents=True,exist_ok=True)
timeouts=dict(browser=145,blender=180)

def run(name,cmd,timeout=90,env=None):
    started=time.perf_counter()
    logfile=OUTPUT/(name+".log")
    with logfile.open("w") as log:
        try:
            result=subprocess.run(cmd,stdout=log,stderr=subprocess.STDOUT,timeout=timeout,env=env,check=False)
            code=result.returncode
        except subprocess.TimeoutExpired:
            code=124
        except OSError:
            code=127
    return dict(exit=code,seconds=time.perf_counter()-started,log=logfile.name)

def fetch(url,file):
    with urllib.request.urlopen(url,timeout=55) as response,file.open("wb") as stream:
        shutil.copyfileobj(response,stream,1024*1024)

def browser():
    result={}
    if run("browser-install",[sys.executable,"-m","pip","install","-q","playwright==1.56.0"],70)["exit"]:
        return {"error":"Playwright install failed"}
    dependencies=run("chromium-deps",[sys.executable,"-m","playwright","install-deps","chromium"],155)
    if dependencies["exit"]:
        run("apt-update",["apt-get","update","-qq"],75)
        run("apt-chromium",["apt-get","install","-y","-qq","libatk1.0-0t64","libatk-bridge2.0-0t64",
                             "libatspi2.0-0t64","libxcomposite1","libvulkan1"],95)
    if run("chromium-install",[sys.executable,"-m","playwright","install","chromium"],120)["exit"]:
        return {"error":"Chromium install failed"}
    tar=ROOT/"three.tgz"
    fetch("https://registry.npmjs.org/three/-/three-0.180.0.tgz",tar)
    public=ROOT/"browser"
    public.mkdir()
    (public/"index.html").write_text(EMBEDDED["atelier-browser.html"])
    with tarfile.open(tar) as pkg:
        for js in ("three.core.js","three.module.js","three.webgpu.js","three.tsl.js"):
            with pkg.extractfile("package/build/"+js) as member:
                (public/js).write_bytes(member.read())
    handler=functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(public))
    web=http.server.ThreadingHTTPServer(("127.0.0.1",0),handler)
    thread=threading.Thread(target=web.serve_forever,daemon=True)
    thread.start()
    from playwright.sync_api import sync_playwright
    flags=["--enable-unsafe-webgpu","--use-angle=vulkan","--enable-features=Vulkan",
           "--disable-vulkan-surface","--disable-dev-shm-usage","--no-sandbox"]
    try:
        with sync_playwright() as pw:
            app=pw.chromium.launch(headless=True,args=flags,timeout=15000)
            for mode in ("webgl2","webgpu"):
                page=app.new_page()
                try:
                    page.goto(f"http://127.0.0.1:{web.server_port}/?mode={mode}",timeout=12000)
                    page.wait_for_function("Boolean(window.proof)",timeout=30000)
                    result[mode]=page.evaluate("window.proof")
                    page.screenshot(path=str(OUTPUT/f"{mode}.png"),timeout=5000)
                except Exception as e:
                    result[mode]={"error":str(e)[:600],"nvidia":False}
                finally:
                    page.close()
            cdp=app.new_browser_cdp_session()
            system=cdp.send("SystemInfo.getInfo")
            (OUTPUT/"chromium-gpu.json").write_text(json.dumps(system.get("gpu",{}),indent=2))
            app.close()
    finally:
        web.shutdown()
    return result

def blender():
    bundle=ROOT/"blender.tar.xz"
    fetch("https://download.blender.org/release/Blender4.3/blender-4.3.2-linux-x64.tar.xz",bundle)
    result={}
    with tarfile.open(bundle) as files:
        files.extractall(ROOT,filter="data")
    source=ROOT/"blender-probe.py"
    source.write_text(EMBEDDED["atelier-blender.py"])
    exe=str(next(ROOT.glob("blender-*/blender")))
    def invoke(name,engine,device):
        env=os.environ.copy()
        env["CUDA_VISIBLE_DEVICES"]=device
        if engine=="eevee":env["EGL_PLATFORM"]="device"
        backend=["--gpu-backend","vulkan","--debug-gpu"] if name.endswith("vulkan") else []
        base=[exe,"-b",*backend,"-t","2","--python-exit-code","1","-P",str(source),"--",engine,str(OUTPUT/(name+".json"))]
        return run(name,base,timeouts["blender"],env)
    result["eevee-vulkan"]=invoke("eevee-vulkan","eevee","0")
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs=[pool.submit(invoke,"cycles-cuda-"+device,"CUDA",device) for device in ("0","1")]
        result["cycles-parallel"]=[job.result() for job in jobs]
    result["optix"]=invoke("cycles-optix","OPTIX","0")
    return result

def voice():
    exist=run("cuda-runtime",[sys.executable,"-c","import onnxruntime as o; assert 'CUDAExecutionProvider' in o.get_available_providers()"],20)
    if exist["exit"]:
        installed=run("cuda-runtime-install",[sys.executable,"-m","pip","install","-q","onnxruntime-gpu==1.23.2"],130)
        if installed["exit"]:return installed
    code=ROOT/"voice-probe.py"
    code.write_text(EMBEDDED["atelier-cuda-voice.py"])
    env=os.environ.copy()
    env["CUDA_VISIBLE_DEVICES"]="0"
    libs=ROOT/"onnx-cuda-libs"
    install=run("cuda12-libraries",[sys.executable,"-m","pip","install","-q","--target",str(libs),
        "nvidia-cublas-cu12","nvidia-cudnn-cu12","nvidia-cufft-cu12","nvidia-curand-cu12",
        "nvidia-cuda-runtime-cu12","nvidia-cuda-nvrtc-cu12","nvidia-nvjitlink-cu12"],220)
    if not install["exit"]:
        dirs=[str(p) for p in libs.glob("nvidia/*/lib")]
        env["LD_LIBRARY_PATH"]=os.pathsep.join(dirs+[env.get("LD_LIBRARY_PATH","")])
    result=run("kokoro-cuda",[sys.executable,str(code),str(OUTPUT/"kokoro-cuda.json")],205,env)
    for f in OUTPUT.glob("model.onnx"):f.unlink()
    for f in OUTPUT.glob("kokoro-ort*"):f.unlink()
    for filename in ("tokenizer.json","pf_dora.bin"):(OUTPUT/filename).unlink(missing_ok=True)
    return result

def wrapped(name,probe):
    try:return name,probe()
    except Exception as e:return name,{"error":str(e)[:500]}

# Inventory and VRAM counters contextualize the new workloads. No repeated CUDA
# matrix or NVENC benchmark is part of this session.
run("inventory",["nvidia-smi","--query-gpu=index,name,uuid,memory.total,driver_version","--format=csv"],15)
with (OUTPUT/"vram.csv").open("w") as traces:
    monitor=subprocess.Popen(["nvidia-smi","--query-gpu=timestamp,index,memory.used,utilization.gpu",
                              "--format=csv","-lms","500"],stdout=traces,stderr=subprocess.DEVNULL)
    try:
        with ThreadPoolExecutor(max_workers=3) as bound:
            tasks=[bound.submit(wrapped,name,probe) for name,probe in
                   (("browser",browser),("blender",blender),("speech",voice))]
            results=dict(task.result() for task in tasks)
    finally:
        monitor.terminate()
        monitor.wait(timeout=10)
(OUTPUT/"run.json").write_text(json.dumps(results,indent=2))
