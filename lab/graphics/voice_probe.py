"""Matched Kokoro ONNX CPU/CUDA research benchmark. Assets must be pre-provisioned lawfully."""
import argparse, hashlib, json, os, subprocess, time, wave
from pathlib import Path
import numpy as np
import onnxruntime as ort
p=argparse.ArgumentParser()
p.add_argument("assets");p.add_argument("--device",choices=["cpu","cuda"],required=True)
p.add_argument("--out",default="graphics-lab-output")
a=p.parse_args();root=Path(a.assets);out=Path(a.out);out.mkdir(parents=True,exist_ok=True)
files={"onnx/model_quantized.onnx":"fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478","tokenizer.json":"77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34","voices/pf_dora.bin":"3da7b5b2d91847ebf5646f57631af6ececae3c29a89cd300f06edf9aa6cfe9ee"}
for name,digest in files.items():
    if hashlib.sha256((root/name).read_bytes()).hexdigest()!=digest:raise ValueError("Asset hash mismatch")
vocab=json.loads((root/"tokenizer.json").read_text())["model"]["vocab"]
text="Às três da manhã, Joana ouviu a própria voz no rádio."
ipa=subprocess.check_output(["espeak-ng","-q","-v","pt-br","--ipa",text],text=True).strip()
symbols=["$"]+[c for c in ipa if c in vocab and c!="$"]+["$"]
ids=np.array([[vocab[c] for c in symbols]],np.int64)
style=np.fromfile(root/"voices/pf_dora.bin",dtype=np.float32)
index=(len(symbols)-2)*256
inputs={"input_ids":ids,"style":style[index:index+256].reshape(1,256),"speed":np.array([1],np.float32)}
provider="CUDAExecutionProvider" if a.device=="cuda" else "CPUExecutionProvider"
if provider not in ort.get_available_providers():raise RuntimeError("Requested provider unavailable")
options=ort.SessionOptions();options.intra_op_num_threads=4;options.enable_profiling=True;options.profile_file_prefix=str(out/("ort-"+a.device))
start=time.perf_counter()
session=ort.InferenceSession(str(root/"onnx/model_quantized.onnx"),sess_options=options,providers=[provider] if a.device=="cpu" else [provider,"CPUExecutionProvider"])
startup=time.perf_counter()-start
session.run(["waveform"],inputs);times=[]
for _ in range(3):
    start=time.perf_counter();pcm=session.run(["waveform"],inputs)[0].reshape(-1);times.append(time.perf_counter()-start)
assert pcm.size and np.isfinite(pcm).all()
trace=json.loads(Path(session.end_profiling()).read_text());counts={}
for event in trace:
    ep=event.get("args",{}).get("provider")
    if ep:counts[ep]=counts.get(ep,0)+1
if a.device=="cuda" and not counts.get("CUDAExecutionProvider"):raise RuntimeError("No CUDA kernel events; CPU fallback is not a GPU pass")
with wave.open(str(out/f"kokoro-{a.device}.wav"),"wb") as wav:
    wav.setparams((1,2,24000,0,"NONE","not compressed"));wav.writeframes((np.clip(pcm,-1,1)*32767).astype("<i2").tobytes())
report={"device":a.device,"provider_events":counts,"providers":session.get_providers(),"ort":ort.__version__,"text":text,"ipa":ipa,"token_count":len(symbols),"startup_s":startup,"infer_s":times,"audio_s":pcm.size/24000}
(out/f"kokoro-{a.device}.json").write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
